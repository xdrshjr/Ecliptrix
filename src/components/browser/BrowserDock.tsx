'use client';

/**
 * BrowserDock — the browser panel (spec §4.6.3, revised by diagnosis
 * editor-footer-hint-browser-dock). A fixed pop-up anchored to the footer's
 * browser button: it opens UPWARDS above the footer (left / bottom / height are
 * written inline from the button's rect), so the preview never reflows. The
 * header's minimize button collapses it to a title bar. The page itself is a
 * native view glued to the viewport placeholder (BrowserViewport); everything
 * else here is DOM.
 *
 * The Agent is visible three ways: the page-side cursor (main process), the
 * breathing ring around the stage while it holds control, and the activity rail.
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import '@/styles/browser-workspace.css';
import { useLocale } from '@/contexts/LocaleContext';
import { useBrowserDockActions, useBrowserWorkspace } from '@/contexts/BrowserWorkspaceContext';
import { fillCopy } from '@/lib/browserWorkspaceCopy';
import { openSettings } from '@/lib/setupEvents';
import { selectActiveTab, selectDisabledReason } from '@/lib/browserWorkspaceStore';
import AgentActivityRail from './AgentActivityRail';
import ApprovalBanner from './ApprovalBanner';
import BrowserStartPage from './BrowserStartPage';
import BrowserTabStrip from './BrowserTabStrip';
import BrowserToolbar from './BrowserToolbar';
import BrowserUnavailable from './BrowserUnavailable';
import BrowserViewport from './BrowserViewport';
import LoginSitesPanel from './LoginSitesPanel';
import ProfileSwitcher from './ProfileSwitcher';
import { ChevronDown, ChevronUp, Globe, Maximize2, Minimize2, X } from './browserIcons';
import { useBrowserCommands } from './useBrowserCommands';
import { useBrowserPrefs } from './useBrowserPrefs';
import { useDockPhase, useDockResize } from './useDockLifecycle';

const DEFAULT_MAX_TABS = 8;
const isBlank = (url: string | undefined) => !url || url === 'about:blank';

/** Footer-anchored pop-up geometry (diagnosis editor-footer-hint-browser-dock). */
export interface DockPlacement { left: number; bottom: number; maxHeight: number }
const DOCK_GAP_PX = 6;
const DOCK_MARGIN_PX = 12;
const DOCK_PREFERRED_HEIGHT = 560;
const DOCK_MIN_HEIGHT = 220;

export interface DockPlacementOptions { dockWidth?: number | null; expanded?: boolean }

/** Anchor rect -> fixed popover box that opens UPWARDS from the footer button. */
export function computeDockPlacement(
  rect: Pick<DOMRect, 'left' | 'top'> | null,
  viewport: { width: number; height: number },
  options: DockPlacementOptions = {},
): DockPlacement {
  if (!rect) {
    return {
      left: DOCK_MARGIN_PX,
      bottom: DOCK_MARGIN_PX,
      maxHeight: Math.max(DOCK_MIN_HEIGHT, viewport.height - DOCK_MARGIN_PX * 2),
    };
  }
  const available = viewport.width - DOCK_MARGIN_PX * 2;
  const effective = options.expanded ? available
    : Math.min(options.dockWidth ?? Math.min(920, available), available);
  const maxLeft = Math.max(DOCK_MARGIN_PX, viewport.width - DOCK_MARGIN_PX - effective);
  return {
    left: Math.max(DOCK_MARGIN_PX, Math.min(rect.left, maxLeft)),
    bottom: Math.max(DOCK_MARGIN_PX, viewport.height - rect.top + DOCK_GAP_PX),
    maxHeight: Math.max(DOCK_MIN_HEIGHT, rect.top - DOCK_GAP_PX - DOCK_MARGIN_PX),
  };
}

export default function BrowserDock() {
  const { t } = useLocale();
  const copy = t.browserWorkspace;
  const snapshot = useBrowserWorkspace();
  const actions = useBrowserDockActions();
  const dockRef = useRef<HTMLElement>(null);
  const { mounted, settled } = useDockPhase(snapshot.dockOpen);
  const prefs = useBrowserPrefs(snapshot.dockOpen);
  const commands = useBrowserCommands(copy.toolbar.shareDraft);
  const resize = useDockResize(dockRef, snapshot.dockWidth, actions.setWidth);
  const workspace = snapshot.workspace;
  const tab = selectActiveTab(snapshot);
  const collapsed = snapshot.collapsed;

  // Footer-anchored pop-up: measure the browser footer button and re-measure on
  // window resize and whenever the timeline (which holds the footer) resizes.
  const [placement, setPlacement] = useState<DockPlacement | null>(null);
  useLayoutEffect(() => {
    if (!snapshot.dockOpen) { setPlacement(null); return undefined; }
    const measure = () => {
      const anchor = document.querySelector<HTMLElement>('[data-browser-footer-anchor]');
      const rect = anchor ? anchor.getBoundingClientRect() : null;
      setPlacement(computeDockPlacement(rect, {
        width: window.innerWidth, height: window.innerHeight,
      }, { dockWidth: snapshot.dockWidth, expanded: snapshot.expanded }));
    };
    measure();
    window.addEventListener('resize', measure);
    const timeline = document.querySelector<HTMLElement>('.ws-timeline');
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (timeline) observer?.observe(timeline);
    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [snapshot.dockOpen, snapshot.dockWidth, snapshot.expanded]);

  // Opening the Dock on an empty workspace gives the user a tab to type into.
  const needsFirstTab = snapshot.dockOpen && !!workspace && workspace.available
    && workspace.tabs.length === 0;
  useEffect(() => { if (needsFirstTab) void commands.openTab(); }, [needsFirstTab, commands]);

  if (!snapshot.hasBridge || !mounted || workspace?.locked) return null;
  const unavailable = selectDisabledReason(snapshot);
  const holder = workspace?.control.holder ?? 'idle';
  const approval = workspace?.approvals.find((item) => item.status === 'pending');
  const activeProfile = workspace?.profiles.find((p) => p.id === workspace.activeProfileId);
  const blank = isBlank(tab?.url);
  const placementStyle: React.CSSProperties = placement
    ? {
      left: placement.left,
      bottom: placement.bottom,
      ...(collapsed ? {} : {
        height: Math.min(DOCK_PREFERRED_HEIGHT, placement.maxHeight),
        maxHeight: placement.maxHeight,
      }),
    }
    : { visibility: 'hidden' };
  const style = {
    ...(snapshot.dockWidth && !snapshot.expanded ? { '--bw-dock-w': `${snapshot.dockWidth}px` } : {}),
    ...placementStyle,
  } as React.CSSProperties;
  // A pure move (same placeholder size) fires no ResizeObserver: this key makes
  // useViewBounds re-send the native view rectangle after every re-anchor.
  const boundsKey = placement
    ? `${placement.left}:${placement.bottom}:${placement.maxHeight}:${collapsed ? 'c' : 'o'}` : null;

  return (
    <aside
      ref={dockRef}
      className="bw-dock"
      role="complementary"
      aria-label={copy.dock.ariaLabel}
      data-browser-dock-root=""
      data-phase={snapshot.dockOpen ? (settled ? 'open' : 'opening') : 'closing'}
      data-expanded={snapshot.expanded || undefined}
      data-collapsed={collapsed || undefined}
      data-agent={holder === 'agent' || undefined}
      style={style}
    >
      <header className="bw-header">
        <span className="bw-title"><Globe size={15} />{copy.title}</span>
        {workspace && (
          <ProfileSwitcher profiles={workspace.profiles} activeId={workspace.activeProfileId}
            agentBusy={holder === 'agent'} />
        )}
        {workspace && (
          <LoginSitesPanel cookieTtlDays={prefs.sessionCookieTtlDays}
            activeProfileId={workspace.activeProfileId} />
        )}
        <span className="bw-spacer" />
        <button type="button" className="bw-icon-btn" aria-pressed={collapsed}
          aria-label={collapsed ? copy.dock.restore : copy.dock.minimize}
          title={collapsed ? copy.dock.restore : copy.dock.minimize}
          onClick={() => actions.setCollapsed(!collapsed)}>
          {collapsed ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
        <button type="button" className="bw-icon-btn" aria-pressed={snapshot.expanded}
          aria-label={snapshot.expanded ? copy.dock.collapse : copy.dock.expand}
          title={snapshot.expanded ? copy.dock.collapse : copy.dock.expand}
          onClick={() => actions.setExpanded(!snapshot.expanded)}>
          {snapshot.expanded ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button type="button" className="bw-icon-btn" aria-label={copy.dock.close}
          title={copy.dock.close} onClick={actions.close}>
          <X size={15} />
        </button>
      </header>

      {!collapsed && (unavailable ? (
        <BrowserUnavailable reason={unavailable}
          onOpenSettings={unavailable === 'disabled' ? () => openSettings('browser') : undefined} />
      ) : (
        <>
          <BrowserTabStrip tabs={workspace?.tabs ?? []} activeTabId={workspace?.activeTabId ?? null}
            maxTabs={DEFAULT_MAX_TABS} onActivate={(id) => void commands.activateTab(id)}
            onClose={(id) => void commands.closeTab(id)} onNewTab={() => void commands.openTab()} />
          <BrowserToolbar tab={tab} holder={holder} searchEngine={prefs.searchEngine}
            onNavigate={(url) => tab && void commands.navigate(tab.id, url)}
            onBack={() => tab && void commands.back(tab.id)}
            onForward={() => tab && void commands.forward(tab.id)}
            onReload={() => tab && void commands.reload(tab.id)}
            onStop={() => tab && void commands.stop(tab.id)}
            onTakeOver={() => void commands.takeOver()}
            onReturnControl={() => void commands.returnControl()}
            onShareWithAgent={() => tab && void commands.shareWithAgent(tab.id, tab.url)} />
          {approval && (
            <ApprovalBanner approval={approval} profileName={activeProfile?.name ?? ''}
              onResolve={(id, decision) => void commands.resolveApproval(id, decision)} />
          )}
          {!snapshot.privacyAcked && (
            <div className="bw-privacy" data-native-inflow="true" role="note">
              <span>{fillCopy(copy.privacy.banner, { days: prefs.sessionCookieTtlDays })}</span>
              <button type="button" className="bw-btn" onClick={actions.ackPrivacy}>
                {copy.privacy.gotIt}
              </button>
            </div>
          )}
          <div className="bw-stage" data-agent={holder === 'agent' || undefined}>
            {tab && blank ? (
              <BrowserStartPage searchEngine={prefs.searchEngine}
                onNavigate={(url) => void commands.navigate(tab.id, url)} />
            ) : (
              <BrowserViewport tab={tab} live={settled && !!tab && !collapsed} locked={false}
                boundsKey={boundsKey}
                onReload={() => tab && void commands.reload(tab.id)}
                onBack={() => tab && void commands.back(tab.id)} />
            )}
          </div>
          <AgentActivityRail entries={workspace?.activity ?? []}
            onOpenTab={(id) => void commands.activateTab(id)} />
        </>
      ))}
      {!snapshot.expanded && !collapsed && (
        <div className="bw-resizer" role="separator" aria-orientation="vertical" tabIndex={0}
          aria-label={copy.dock.resize} data-dragging={resize.dragging || undefined}
          {...resize.handleProps} />
      )}
    </aside>
  );
}

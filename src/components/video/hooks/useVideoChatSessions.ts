import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage, Conversation } from '@/types';
import { createConversationViewCache } from
  '../components/VideoChatWindow/conversationViewCache';
import type { VideoChatContentBridge } from './useVideoChatContentBridge';
import {
  createConversation as makeConversation, defaultConversationTitle,
  isValidConversationTitle, removeConversation, resolveActiveConversationId,
  surfaceOfConversation,
  type AssistantSurface, type ConversationActionResult, type ConversationSlice,
  type ConversationWriteScope,
} from './videoChatSessionModel';

interface Options {
  projectKey: string;
  contentBridge: VideoChatContentBridge;
  isConversationReady: boolean;
  getBusyReason(): string | null;
  labels: { defaultTitle: string };
  /** 当前形态；缺省 'agent'（现有测试不传也能编译，评审 RV2-10）。 */
  surface?: AssistantSurface;
}

/** 同面删除时把删后的同面结果写回全量列表，保持两面会话的原有顺序。 */
function mergeSurfaceDeletion(
  all: readonly Conversation[], deleted: readonly Conversation[],
  surface: AssistantSurface,
): Conversation[] {
  const merged: Conversation[] = [];
  let cursor = 0;
  for (const item of all) {
    if (surfaceOfConversation(item) !== surface) merged.push(item);
    else if (cursor < deleted.length) merged.push(deleted[cursor++]);
  }
  while (cursor < deleted.length) merged.push(deleted[cursor++]);
  return merged;
}

/** 项目拥有持久内容，此 hook 只拥有事务锁、失效代次和视图缓存。 */
export function useVideoChatSessions(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const instance = useRef<object>({});
  const alive = useRef(true);
  const epochs = useRef(new Map<string, number>());
  const selectionEpoch = useRef(0);
  const structuralSeq = useRef<number | null>(null);
  const initialized = useRef(false);
  const [, refreshInitialization] = useState(false);
  const cache = useRef(createConversationViewCache(options.projectKey));
  const viewCache = cache.current;
  const bridge = options.contentBridge;
  const lastActiveBySurface = useRef<Record<AssistantSurface, string | null>>({
    chat: null, agent: null,
  });
  const currentSurface = () => latest.current.surface ?? 'agent';
  const getIsMutating = useCallback(() => structuralSeq.current !== null &&
    latest.current.contentBridge.isCommitPending(structuralSeq.current), []);
  const isMutating = getIsMutating();
  const surface = currentSurface();
  const rawConversations = bridge.contentRef.current?.conversations ?? [];
  const conversations = rawConversations.filter(item =>
    surfaceOfConversation(item) === surface);
  const rawActiveId = bridge.getActiveConversationId();
  const activeConversationId = conversations.some(item => item.id === rawActiveId)
    ? rawActiveId
    : resolveActiveConversationId(conversations,
      lastActiveBySurface.current[surface]);
  const isReady = options.isConversationReady && initialized.current &&
    !!activeConversationId;
  const ready = useRef(isReady);
  ready.current = isReady;
  useEffect(() => {
    alive.current = true;
    const flush = () => viewCache.flushAll();
    window.addEventListener('pagehide', flush);
    return () => {
      alive.current = false;
      viewCache.dispose();
      window.removeEventListener('pagehide', flush);
    };
  }, [viewCache]);
  const newConversation = useCallback((forSurface: AssistantSurface) => {
    const { contentBridge, labels } = latest.current;
    return makeConversation(`video-chat-${crypto.randomUUID()}`,
      defaultConversationTitle(
        contentBridge.contentRef.current?.conversations ?? [],
        labels.defaultTitle), forSurface);
  }, []);
  useEffect(() => {
    if (!options.isConversationReady || !bridge.contentRef.current ||
        initialized.current) return;
    initialized.current = true;
    const list = bridge.contentRef.current.conversations ?? [];
    const active = currentSurface();
    const filtered = list.filter(item => surfaceOfConversation(item) === active);
    const fallback = filtered.length ? null : newConversation(active);
    const resolved = resolveActiveConversationId(filtered,
      lastActiveBySurface.current[active] ?? bridge.getActiveConversationId());
    const committed = bridge.commitConversations(slice => {
      const sliceSurface = (slice.conversations ?? []).filter(item =>
        surfaceOfConversation(item) === active);
      const alreadyActive = !fallback &&
        sliceSurface.some(item => item.id === slice.activeConversationId);
      return {
        conversations: fallback
          ? [...slice.conversations, fallback] : slice.conversations,
        activeConversationId: fallback?.id ?? (alreadyActive
          ? slice.activeConversationId : resolveActiveConversationId(
            sliceSurface, lastActiveBySurface.current[active] ?? resolved)),
      };
    });
    if (committed.ok) {
      structuralSeq.current = committed.seq;
      refreshInitialization(true);
    }
    else initialized.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.isConversationReady, bridge, newConversation]);
  const transact = useCallback((transform: (
    slice: ConversationSlice,
  ) => ConversationSlice, target?: string): ConversationActionResult => {
    const current = latest.current;
    if (!alive.current || !ready.current) return { ok: false,
      reason: 'not_ready' };
    if (getIsMutating() || current.getBusyReason()) return {
      ok: false, reason: 'busy',
    };
    const oldId = current.contentBridge.getActiveConversationId();
    const existing = target
      ? current.contentBridge.getConversation(target) : undefined;
    if (target && (!existing ||
        surfaceOfConversation(existing) !== (current.surface ?? 'agent')))
      return { ok: false, reason: 'not_found' };
    if (oldId) viewCache.flushDraft(oldId);
    const result = current.contentBridge.commitConversations(transform);
    if (!result.ok) return { ok: false, reason: 'publish_failed' };
    structuralSeq.current = result.seq;
    const id = current.contentBridge.getActiveConversationId();
    if (id !== oldId) selectionEpoch.current++;
    return { ok: true, conversationId: id ?? undefined };
  }, [getIsMutating, viewCache]);
  const rememberActive = useCallback((forSurface: AssistantSurface,
    id: string | null | undefined) => {
    if (id) lastActiveBySurface.current[forSurface] = id;
  }, []);
  const createConversation = useCallback(() => {
    const forSurface = currentSurface();
    const conversation = newConversation(forSurface);
    const result = transact(slice => ({
      conversations: [...slice.conversations, conversation],
      activeConversationId: conversation.id,
    }));
    if (result.ok) rememberActive(forSurface, conversation.id);
    return result;
  }, [newConversation, transact, rememberActive]);
  const selectConversation = useCallback((id: string) => {
    const result = transact(slice => ({
      ...slice, activeConversationId: id,
    }), id);
    if (result.ok) rememberActive(currentSurface(), id);
    return result;
  }, [transact, rememberActive]);
  /**
   * 原子切换形态：在一次 commitConversations 事务里把 active 指到目标面的
   * 会话（无则新建并追加）。调用方需紧随其后 setAssistantSurface(next)，
   * 让桥上的 active 与形态在同一 tick 一致（评审 RV2-03 / 通过条件 3）。
   */
  const switchSurface = useCallback((next: AssistantSurface):
  ConversationActionResult => {
    const current = latest.current;
    if (!alive.current || !ready.current) return {
      ok: false, reason: 'not_ready',
    };
    if (getIsMutating() || current.getBusyReason()) return {
      ok: false, reason: 'busy',
    };
    const oldId = current.contentBridge.getActiveConversationId();
    const all = current.contentBridge.contentRef.current?.conversations ?? [];
    const nextList = all.filter(item => surfaceOfConversation(item) === next);
    const remembered = lastActiveBySurface.current[next];
    const picked = remembered && nextList.some(item => item.id === remembered)
      ? remembered : nextList[0]?.id ?? null;
    const created = picked ? null : newConversation(next);
    const targetId = picked ?? created!.id;
    if (oldId) viewCache.flushDraft(oldId);
    const result = current.contentBridge.commitConversations(prev => ({
      conversations: created
        ? [...prev.conversations, created] : prev.conversations,
      activeConversationId: targetId,
    }));
    if (!result.ok) return { ok: false, reason: 'publish_failed' };
    structuralSeq.current = result.seq;
    lastActiveBySurface.current[next] = targetId;
    if (targetId !== oldId) selectionEpoch.current++;
    return { ok: true, conversationId: targetId };
  }, [getIsMutating, viewCache, newConversation]);
  const renameConversation = useCallback((id: string, title: string) => {
    if (!isValidConversationTitle(title)) return {
      ok: false, reason: 'invalid_title',
    } as ConversationActionResult;
    return transact(slice => ({ ...slice,
      conversations: slice.conversations.map(item => item.id === id
        ? { ...item, title: title.trim(), updatedAt: new Date() } : item),
    }), id);
  }, [transact]);
  const deleteConversation = useCallback((id: string) => {
    const forSurface = currentSurface();
    const fallback = newConversation(forSurface);
    const result = transact(slice => {
      const filtered = slice.conversations.filter(item =>
        surfaceOfConversation(item) === forSurface);
      const activeInSurface = filtered.some(item =>
        item.id === slice.activeConversationId)
        ? slice.activeConversationId
        : resolveActiveConversationId(filtered,
          lastActiveBySurface.current[forSurface]);
      const removed = removeConversation(filtered, activeInSurface, id, fallback);
      return {
        conversations: mergeSurfaceDeletion(slice.conversations,
          removed.conversations, forSurface),
        activeConversationId: removed.activeConversationId,
      };
    }, id);
    if (result.ok) {
      rememberActive(forSurface, result.conversationId);
      epochs.current.set(id, (epochs.current.get(id) ?? 0) + 1);
      viewCache.remove(id);
    }
    return result;
  }, [newConversation, transact, viewCache, rememberActive]);
  const clearMessages = useCallback((id: string) => {
    const result = transact(slice => ({ ...slice,
      conversations: slice.conversations.map(item => item.id === id
        ? { ...item, messages: [], updatedAt: new Date() } : item),
    }), id);
    if (result.ok) epochs.current.set(id, (epochs.current.get(id) ?? 0) + 1);
    return result;
  }, [transact]);
  const captureWriteScope = useCallback((id: string) =>
    alive.current && latest.current.contentBridge.getConversation(id)
      ? { instanceToken: instance.current, conversationId: id,
        messagesEpoch: epochs.current.get(id) ?? 0 } : null, []);
  const isScopeValid = useCallback((scope: ConversationWriteScope) =>
    alive.current && scope.instanceToken === instance.current &&
    scope.messagesEpoch === (epochs.current.get(scope.conversationId) ?? 0)
    && !!latest.current.contentBridge.getConversation(scope.conversationId), []);
  const writeMessages = useCallback((scope: ConversationWriteScope,
    messages: ChatMessage[]): boolean => {
    if (!isScopeValid(scope)) return false;
    return latest.current.contentBridge.commitConversations(slice => ({
      ...slice, conversations: slice.conversations.map(item =>
        item.id === scope.conversationId
          ? { ...item, messages, updatedAt: new Date() } : item),
    })).ok;
  }, [isScopeValid]);
  const getSelectionEpoch = useCallback(() => selectionEpoch.current, []);
  return { conversations, activeConversationId,
    activeConversation: activeConversationId
      ? bridge.getConversation(activeConversationId) : undefined,
    isReady, isMutating, getIsMutating, viewCache, createConversation,
    switchSurface, selectConversation, renameConversation, deleteConversation,
    clearMessages, captureWriteScope, isScopeValid, writeMessages,
    getSelectionEpoch };
}

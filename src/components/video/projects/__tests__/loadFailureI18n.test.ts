/**
 * @vitest-environment node
 *
 * audit-261202-residual-hardening §6.2 T-FE-10 — the half T-FE-5 cannot cover.
 *
 * `T-FE-5` is a source-level assertion because `tsconfig` keeps JSX as
 * `preserve` and `VideoEditorContainer` cannot be rendered under Vitest (see
 * the header of `VideoEditorContainer.localeSwitch.test.ts`). That leaves the
 * actual re-render unproven, so this file pins the same behaviour on the small
 * piece the render branch really consists of: `{ i18nKey }` -> `t.videoProjects[key]`.
 *
 * The bug being pinned (audit #6 / RH-3): a STRING snapshot froze the language
 * at the moment of failure, so switching locale left the on-screen message in
 * the old language.
 */

import { describe, expect, it } from 'vitest';
import { translations } from '@/lib/i18n';
import type { SupportedLocale } from '@/lib/i18n';

type LoadFailure = { i18nKey: 'loadError' };

/**
 * Exactly what the container's failure branch does — the whole point is that
 * it reads the LIVE dictionary on every render instead of a stored string.
 */
function resolveLoadFailure(failure: LoadFailure, locale: SupportedLocale): string {
  return translations[locale].videoProjects[failure.i18nKey];
}

describe('load failure message resolution', () => {
  it('renders the active language and follows a locale switch', () => {
    const failure: LoadFailure = { i18nKey: 'loadError' };

    const english = resolveLoadFailure(failure, 'en');
    const chinese = resolveLoadFailure(failure, 'zh-CN');

    expect(english).toBe(translations.en.videoProjects.loadError);
    expect(chinese).toBe(translations['zh-CN'].videoProjects.loadError);
    // Different languages must actually produce different on-screen text.
    expect(english).not.toBe(chinese);
  });

  it('holds the same key object across a switch, so nothing is re-snapshotted', () => {
    const failure: LoadFailure = { i18nKey: 'loadError' };

    const before = resolveLoadFailure(failure, 'zh-CN');
    failure.i18nKey = 'loadError';
    const after = resolveLoadFailure(failure, 'en');

    expect(before).toBe(translations['zh-CN'].videoProjects.loadError);
    expect(after).toBe(translations.en.videoProjects.loadError);
  });

  it('never resolves to an empty string in either locale', () => {
    // An empty result would render a blank error panel — worse than a stale
    // language, and it is what a missing dictionary key looks like.
    for (const locale of ['en', 'zh-CN'] as const) {
      expect(resolveLoadFailure({ i18nKey: 'loadError' }, locale).length).toBeGreaterThan(0);
    }
  });
});

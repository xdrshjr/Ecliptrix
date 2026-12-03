/**
 * Resolve a dotted i18n key against the active translation object.
 *
 * Exists so notifications can store a KEY instead of a rendered string (audit
 * #6: a toast raised in English stayed English after switching to 中文). No
 * i18n framework is involved — `t` is the plain object from `LocaleContext`, so
 * a dot-path lookup is all that is needed.
 */

const warned = new Set<string>();

export function resolveI18nKey(
  tree: unknown,
  key: string,
  params?: Record<string, string | number>,
): string {
  const value = key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === 'object'
          ? (node as Record<string, unknown>)[part]
          : undefined,
      tree,
    );

  if (typeof value !== 'string') {
    // Warn once per key: a typo must be visible during development without
    // flooding the console on every re-render.
    if (!warned.has(key)) {
      warned.add(key);
      console.warn(`[i18n] unknown key: ${key}`);
    }
    return key;
  }

  if (!params) return value;
  return Object.entries(params).reduce(
    (text, [name, replacement]) =>
      // split/join replaces ALL occurrences — same convention as the existing
      // `{name}` handling in VideoProjectListView.
      text.split(`{${name}}`).join(String(replacement)),
    value,
  );
}

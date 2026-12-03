/**
 * audit #5 follow-up: naming helpers for user-facing project names.
 *
 * The sample-project path used to reuse the BUTTON copy as the project name
 * ("Start from an example" / "从示例项目开始"), so the list showed a project
 * literally named after the button. These helpers keep that copy out of the
 * data model.
 */

/** Sequential-suffix budget: `${base} 2` … `${base} 99`, then give up probing. */
const MAX_SUFFIX = 99;

/**
 * Returns a name not present in `existing`.
 *
 * `base` is returned unchanged when unused; otherwise `${base} 2`, `${base} 3`…
 * up to `${base} 99`. Past that we return `${base} 100` without probing, so the
 * function always terminates (a malformed list full of clones must not spin).
 *
 * Pure: no localStorage, no network, no clock — directly unit-testable.
 *
 * `existing` MUST be the UNFILTERED project name list. Passing the
 * search-filtered list would miss a same-named project hidden by the active
 * query and produce a duplicate.
 */
export function uniquifyName(existing: readonly string[], base: string): string {
  const trimmed = base.trim();
  // An empty base has nothing to disambiguate; fall back to the caller's
  // untitled convention rather than returning " 2".
  if (!trimmed) return base;

  const taken = new Set(existing.map((name) => name.trim()));
  if (!taken.has(trimmed)) return trimmed;

  for (let n = 2; n <= MAX_SUFFIX; n += 1) {
    const candidate = `${trimmed} ${n}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${trimmed} ${MAX_SUFFIX + 1}`;
}

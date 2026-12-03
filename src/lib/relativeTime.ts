/**
 * @deprecated Use `@/lib/apiTime` instead — it is the single entry point for
 * API timestamp parsing and formatting (audit #2 / #14). This file is kept as a
 * forwarding shell only because existing call sites import this path; deleting
 * it would break any caller outside the audit's scan.
 */
export { formatRelativeTime } from './apiTime';


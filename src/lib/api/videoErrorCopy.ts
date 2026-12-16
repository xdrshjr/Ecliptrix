/**
 * Localized copy for AI-video error codes.
 *
 * Backend responses carry stable machine codes (`video_task_not_found`,
 * `router_invalid_request`, ...). Every UI surface that shows an error must
 * pass the raw value through `describeVideoError` first so the raw code never
 * reaches the user. Already-localized text is returned unchanged (idempotent),
 * which makes it safe to wrap persisted strings a second time.
 */

export interface VideoErrorCopySource {
  errorCodes: Record<string, string>;
  generationFailed: string;
}

export function describeVideoError(
  value: string | null | undefined,
  copy: VideoErrorCopySource,
  options?: { fallbackUnknownCode?: boolean },
): string {
  if (!value) return copy.generationFailed;
  const code = value.trim();
  if (!code) return copy.generationFailed;
  const mapped = copy.errorCodes[code];
  if (mapped) return mapped;
  // Known machine-code shape (lowercase + underscores): never show it raw by
  // default - fall back to the generic copy unless the caller opts out.
  if (/^[a-z][a-z0-9_]*$/.test(code)) {
    return options?.fallbackUnknownCode === false ? code : copy.generationFailed;
  }
  return code;
}

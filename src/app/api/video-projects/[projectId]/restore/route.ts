import { createPassthroughRoute } from '@/lib/api/server/backend-proxy'

// audit #13: undo a soft delete. Same passthrough pattern as the sibling
// `[projectId]/route.ts` — the Next layer holds no business logic here.
export const { POST } = createPassthroughRoute(
  (p) => `/api/video-projects/${p.projectId}/restore`,
)

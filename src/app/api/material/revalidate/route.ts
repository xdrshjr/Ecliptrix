import { createPassthroughRoute } from '@/lib/api/server/backend-proxy'

// BFF proxy for the batch cached-material revalidation endpoint.
//
// Called once when a project opens to verify every persisted
// `cacheStatus='ready'` cache reference against the backend: dead cache rows
// are healed to `failed` and `remote_url` is returned so the editor can fall
// back to the origin source. Forwarded as a buffered JSON pass-through —
// the response is small and the caller needs the full body before patching.
export const { POST } = createPassthroughRoute('/api/material/revalidate')

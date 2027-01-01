// worker/search-covers.ts
// GET /search-covers.json: the public cover pictures in R2. Lists ONE folder only, never the whole bucket.
import { COVER_MANIFEST_PATH, COVER_PREFIX, isCoverKey } from '../src/lib/searchCovers.ts'

interface Listing {
  objects: { key: string; size: number }[]
  truncated: boolean
  cursor?: string
}
export interface SearchCoversEnv {
  PUBLIC_ASSETS?: { list(options: { prefix: string; limit: number; cursor?: string }): Promise<Listing> }
}
type EdgeCache = { match(key: string): Promise<Response | undefined>; put(key: string, res: Response): Promise<void> }

/** Bigger files are skipped so one forgotten original cannot slow the page down. */
const MAX_BYTES = 600_000

function json(keys: string[], maxAge: number): Response {
  return new Response(JSON.stringify({ keys }), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
    },
  })
}

export async function handleSearchCovers(request: Request, env: SearchCoversEnv): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.pathname !== COVER_MANIFEST_PATH) return null
  if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } })
  if (!env.PUBLIC_ASSETS) return json([], 0)

  const cache = (globalThis as { caches?: { default?: EdgeCache } }).caches?.default
  // The query string is dropped from the cache key, so it cannot be used to force R2 listings.
  const cacheKey = `${url.origin}${COVER_MANIFEST_PATH}`
  try {
    const hit = await cache?.match(cacheKey)
    if (hit) return hit
    const keys: string[] = []
    let cursor: string | undefined
    for (let page = 0; page < 5; page++) {
      const list: Listing = await env.PUBLIC_ASSETS.list({ prefix: COVER_PREFIX, limit: 200, cursor })
      for (const o of list.objects) if (o.size <= MAX_BYTES && isCoverKey(o.key)) keys.push(o.key)
      if (!list.truncated) break
      cursor = list.cursor
    }
    const res = json(keys, 300)
    await cache?.put(cacheKey, res.clone())
    return res
  } catch (error) {
    console.error('search-covers', error)
    return json([], 0)
  }
}

import type { ResolvedSource } from '../shared/types'

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function cacheKeyUrl(request: Request, namespace: string, value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  const origin = new URL(request.url).origin
  return `${origin}/__proxy_cache/${namespace}/${toHex(digest)}`
}

export async function sourceCacheKey(request: Request, source: ResolvedSource): Promise<Request> {
  return new Request(await cacheKeyUrl(request, 'download-v1', source.fetchUrl), { method: 'GET' })
}

export async function releaseCacheKey(
  request: Request,
  owner: string,
  repo: string,
  tag: string | undefined,
): Promise<Request> {
  return new Request(
    await cacheKeyUrl(request, 'release-v1', `${owner}/${repo}/${tag ?? 'latest'}`),
    { method: 'GET' },
  )
}

export async function matchCache(key: Request): Promise<Response | undefined> {
  try {
    return await caches.default.match(key)
  } catch {
    return undefined
  }
}

export function putCache(
  ctx: ExecutionContext,
  key: Request,
  response: Response,
  requestId: string,
): void {
  const headers = new Headers(response.headers)
  headers.delete('Access-Control-Allow-Origin')
  headers.delete('Cross-Origin-Resource-Policy')
  headers.delete('X-GH-Proxy-Cache')
  headers.delete('X-Request-Id')
  headers.delete('Vary')

  const cacheable = new Response(response.clone().body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })

  ctx.waitUntil(
    caches.default.put(key, cacheable).catch((error: unknown) => {
      const name = error instanceof Error ? error.name : 'UnknownError'
      console.warn(JSON.stringify({ level: 'warn', requestId, code: 'cache_put_failed', error: name }))
    }),
  )
}

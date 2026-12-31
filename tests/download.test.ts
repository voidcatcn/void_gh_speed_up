import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDownloadPassCookie, createSignedDownloadPath } from '../worker/access'
import { handleDownload } from '../worker/download'
import type { Env } from '../worker/env'

const SECRET = 'test-turnstile-secret'
const LARGE_SIZE = 60_000_000
const baseEnv = { ASSETS: {}, TURNSTILE_SECRET_KEY: SECRET } as Env
const cors = { allowed: true }

afterEach(() => {
  vi.unstubAllGlobals()
})

function makeRequest(
  path = '/github.com/acme/repo/releases/download/v1.0.0/large.zip',
  options: { cookie?: string; method?: string; range?: string; headers?: Record<string, string> } = {},
): Request {
  const headers = new Headers({ 'CF-Connecting-IP': '203.0.113.9' })

  if (options.cookie) {
    headers.set('Cookie', options.cookie)
  }
  if (options.range) {
    headers.set('Range', options.range)
  }
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    headers.set(name, value)
  }

  return new Request(`https://proxy.example${path}`, {
    method: options.method ?? 'GET',
    headers,
  })
}

async function issuePassCookie(): Promise<{ cookie: string; pair: string }> {
  const cookie = (await createDownloadPassCookie(
    new Request('https://proxy.example/api/download-access', {
      headers: { 'CF-Connecting-IP': '203.0.113.9' },
    }),
    baseEnv,
  ))!

  return { cookie, pair: cookie.split(';', 1)[0]! }
}

function stubCache(entry: Response | undefined) {
  const match = vi.fn(async () => entry)
  const put = vi.fn(async () => undefined)
  vi.stubGlobal('caches', { default: { match, put } })
  return { match, put }
}

function createContext(): { ctx: ExecutionContext; drain: () => Promise<void> } {
  const tasks: Promise<unknown>[] = []
  const ctx = {
    waitUntil(task: Promise<unknown>) {
      tasks.push(task)
    },
    passThroughOnException() {},
  } as unknown as ExecutionContext

  return {
    ctx,
    drain: async () => {
      await Promise.allSettled(tasks)
    },
  }
}

async function errorCode(response: Response): Promise<string | undefined> {
  const body = (await response.json()) as { error?: { code?: string } }
  return body.error?.code
}

describe('handleDownload CAPTCHA enforcement', () => {
  it('blocks an uncached large file before issuing an upstream GET', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(null, { status: 200, headers: { 'Content-Length': String(LARGE_SIZE) } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    stubCache(undefined)
    const { ctx } = createContext()

    const response = await handleDownload(makeRequest(), baseEnv, ctx, 'req-large', cors)

    expect(response.status).toBe(403)
    expect(await errorCode(response)).toBe('captcha_required')
    expect(response.headers.get('X-Captcha-Required')).toBe('1')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'HEAD' })
  })

  it('allows a large file after a valid signed pass', async () => {
    const { pair } = await issuePassCookie()
    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      expect(init?.method).toBe('GET')
      return new Response('large-body', {
        status: 200,
        headers: { 'Content-Length': String(LARGE_SIZE), 'Content-Type': 'application/octet-stream' },
      })
    })
    vi.stubGlobal('fetch', fetchMock)
    stubCache(undefined)
    const { ctx, drain } = createContext()

    const response = await handleDownload(
      makeRequest(undefined, { cookie: pair }),
      baseEnv,
      ctx,
      'req-pass',
      cors,
    )

    expect(response.status).toBe(200)
    expect(await response.text()).toBe('large-body')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await drain()
  })

  it('redirects browser navigation with a valid pass to a signed URL for extension handoff', async () => {
    const { pair } = await issuePassCookie()
    const firstFetch = vi.fn()
    vi.stubGlobal('fetch', firstFetch)
    stubCache(undefined)
    const { ctx, drain } = createContext()

    const redirect = await handleDownload(
      makeRequest(undefined, {
        cookie: pair,
        headers: { Accept: 'text/html', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Mode': 'navigate' },
      }),
      baseEnv,
      ctx,
      'req-pass-redirect',
      cors,
    )

    expect(redirect.status).toBe(302)
    expect(redirect.headers.get('Cache-Control')).toBe('no-store')
    const location = redirect.headers.get('Location')
    expect(location).toMatch(/^\/__download\/\d+\.[a-f0-9]{64}\/github\.com\/acme\/repo\/releases\/download\/v1\.0\.0\/large\.zip$/)
    expect(firstFetch).not.toHaveBeenCalled()

    const downloaderFetch = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      expect(init?.method).toBe('GET')
      return new Response('large-body', {
        status: 200,
        headers: { 'Content-Length': String(LARGE_SIZE), 'Content-Type': 'application/octet-stream' },
      })
    })
    vi.stubGlobal('fetch', downloaderFetch)
    stubCache(undefined)

    const downloaded = await handleDownload(
      new Request(`https://proxy.example${location}`, {
        headers: { Accept: '*/*', 'CF-Connecting-IP': '203.0.113.9' },
      }),
      baseEnv,
      ctx,
      'req-extension-download',
      cors,
    )

    expect(downloaded.status).toBe(200)
    expect(await downloaded.text()).toBe('large-body')
    expect(downloaderFetch).toHaveBeenCalledTimes(1)
    await drain()
  })

  it('rejects tampered signed URLs and redirects browser navigation to the canonical path', async () => {
    const proxyPath = '/github.com/acme/repo/releases/download/v1.0.0/large.zip'
    const signed = (await createSignedDownloadPath(
      new Request('https://proxy.example/api/download-access', {
        headers: { 'CF-Connecting-IP': '203.0.113.9' },
      }),
      baseEnv,
      proxyPath,
    ))!
    const tampered = signed.replace('/large.zip', '/other.zip')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    stubCache(undefined)
    const { ctx } = createContext()

    const curlResponse = await handleDownload(
      new Request(`https://proxy.example${tampered}`, {
        headers: { Accept: '*/*', 'CF-Connecting-IP': '203.0.113.9' },
      }),
      baseEnv,
      ctx,
      'req-tampered-curl',
      cors,
    )
    expect(curlResponse.status).toBe(403)
    expect(await errorCode(curlResponse)).toBe('captcha_required')

    const browserResponse = await handleDownload(
      new Request(`https://proxy.example${tampered}`, {
        headers: {
          Accept: 'text/html',
          'Sec-Fetch-Dest': 'document',
          'CF-Connecting-IP': '203.0.113.9',
        },
      }),
      baseEnv,
      ctx,
      'req-tampered-browser',
      cors,
    )
    expect(browserResponse.status).toBe(302)
    expect(browserResponse.headers.get('Location')).toBe('/github.com/acme/repo/releases/download/v1.0.0/other.zip')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('allows a small uncached file without CAPTCHA', async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'HEAD') {
        return new Response(null, { status: 200, headers: { 'Content-Length': '10' } })
      }

      return new Response('small-body', {
        status: 200,
        headers: { 'Content-Length': '10', 'Content-Type': 'application/octet-stream' },
      })
    })
    vi.stubGlobal('fetch', fetchMock)
    stubCache(undefined)
    const { ctx, drain } = createContext()

    const response = await handleDownload(makeRequest(), baseEnv, ctx, 'req-small', cors)

    expect(response.status).toBe(200)
    expect(await response.text()).toBe('small-body')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'HEAD' })
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({ method: 'GET' })
    await drain()
  })

  it('blocks a cached large response when the pass is missing', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { put } = stubCache(
      new Response('cached-large', {
        status: 200,
        headers: { 'Content-Length': String(LARGE_SIZE) },
      }),
    )
    const { ctx } = createContext()

    const response = await handleDownload(makeRequest(), baseEnv, ctx, 'req-cache-large', cors)

    expect(response.status).toBe(403)
    expect(await errorCode(response)).toBe('captcha_required')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(put).not.toHaveBeenCalled()
  })

  it('blocks a cached response whose size is unknown', async () => {
    vi.stubGlobal('fetch', vi.fn())
    stubCache(new Response('cached-unknown', { status: 200 }))
    const { ctx } = createContext()

    const response = await handleDownload(makeRequest(), baseEnv, ctx, 'req-cache-unknown', cors)

    expect(response.status).toBe(403)
    expect(await errorCode(response)).toBe('captcha_required')
  })

  it('serves a cached small response without hitting upstream', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    stubCache(
      new Response('cached-small', {
        status: 200,
        headers: { 'Content-Length': '12', 'Content-Type': 'application/octet-stream' },
      }),
    )
    const { ctx } = createContext()

    const response = await handleDownload(makeRequest(), baseEnv, ctx, 'req-cache-small', cors)

    expect(response.status).toBe(200)
    expect(response.headers.get('X-GH-Proxy-Cache')).toBe('HIT')
    expect(await response.text()).toBe('cached-small')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('blocks large Range and HEAD requests without a pass', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(null, { status: 200, headers: { 'Content-Length': String(LARGE_SIZE) } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    stubCache(undefined)
    const { ctx } = createContext()

    const rangeResponse = await handleDownload(
      makeRequest(undefined, { range: 'bytes=0-99' }),
      baseEnv,
      ctx,
      'req-range',
      cors,
    )
    expect(rangeResponse.status).toBe(403)
    expect(await errorCode(rangeResponse)).toBe('captcha_required')

    const headResponse = await handleDownload(
      makeRequest(undefined, { method: 'HEAD' }),
      baseEnv,
      ctx,
      'req-head',
      cors,
    )
    expect(headResponse.status).toBe(403)
    expect(await errorCode(headResponse)).toBe('captcha_required')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('keeps restricted GitHub API metadata exempt from the file CAPTCHA', async () => {
    const fetchMock = vi.fn(async () =>
      new Response('{}', {
        status: 200,
        headers: { 'Content-Length': '2', 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    stubCache(undefined)
    const { ctx, drain } = createContext()

    const response = await handleDownload(
      makeRequest('/api.github.com/repos/acme/repo'),
      baseEnv,
      ctx,
      'req-api',
      cors,
    )

    expect(response.status).toBe(200)
    expect(await response.text()).toBe('{}')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'GET' })
    await drain()
  })

  it('serves the verification app at the original file URL for browser navigation', async () => {
    const upstreamFetch = vi.fn(async () =>
      new Response(null, { status: 200, headers: { 'Content-Length': String(LARGE_SIZE) } }),
    )
    vi.stubGlobal('fetch', upstreamFetch)
    stubCache(undefined)
    const assetsFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : input.toString()
      expect(url).toBe('https://proxy.example/')

      return new Response('<!doctype html><html><body><div id="app"></div></body></html>', {
        status: 200,
        headers: {
          'Content-Type': 'text/html',
          'Content-Encoding': 'gzip',
          'Content-Length': '999',
          'Content-Security-Policy': "default-src 'none'",
          ETag: '"old"',
          'Set-Cookie': 'old=1',
        },
      })
    })
    const env = { ASSETS: { fetch: assetsFetch }, TURNSTILE_SECRET_KEY: SECRET } as unknown as Env
    const { ctx } = createContext()

    const response = await handleDownload(
      makeRequest(undefined, {
        headers: {
          Accept: 'text/html,application/xhtml+xml',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
        },
      }),
      env,
      ctx,
      'req-navigation',
      cors,
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8')
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(response.headers.get('CDN-Cache-Control')).toBe('no-store')
    expect(response.headers.get('Cloudflare-CDN-Cache-Control')).toBe('no-store')
    expect(response.headers.get('X-Captcha-Required')).toBe('1')
    expect(response.headers.get('Content-Encoding')).toBeNull()
    expect(response.headers.get('Content-Length')).toBeNull()
    expect(response.headers.get('ETag')).toBeNull()
    expect(response.headers.get('Set-Cookie')).toBeNull()
    expect(response.headers.get('Content-Security-Policy')).toContain('https://challenges.cloudflare.com')
    expect(response.headers.get('Content-Security-Policy')).not.toContain("default-src 'none'")
    expect(await response.text()).toContain('id="app"')
    expect(upstreamFetch).toHaveBeenCalledTimes(1)
    expect(assetsFetch).toHaveBeenCalledTimes(1)
  })

  it('serves the verification app for repeated browser navigation even when cached', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { put } = stubCache(
      new Response('cached-large', {
        status: 200,
        headers: { 'Content-Length': String(LARGE_SIZE) },
      }),
    )
    const assetsFetch = vi.fn(async () => new Response('<div id="app"></div>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    }))
    const env = { ASSETS: { fetch: assetsFetch }, TURNSTILE_SECRET_KEY: SECRET } as unknown as Env
    const { ctx } = createContext()

    const response = await handleDownload(
      makeRequest(undefined, { headers: { Accept: 'text/html' } }),
      env,
      ctx,
      'req-navigation-cache',
      cors,
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8')
    expect(await response.text()).toContain('id="app"')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(put).not.toHaveBeenCalled()
  })

  it('keeps Range and iframe requests on the JSON 403 path', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(null, { status: 200, headers: { 'Content-Length': String(LARGE_SIZE) } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    stubCache(undefined)
    const assetsFetch = vi.fn()
    const env = { ASSETS: { fetch: assetsFetch }, TURNSTILE_SECRET_KEY: SECRET } as unknown as Env
    const { ctx } = createContext()

    const rangeResponse = await handleDownload(
      makeRequest(undefined, {
        range: 'bytes=0-99',
        headers: { Accept: 'text/html', 'Sec-Fetch-Dest': 'document' },
      }),
      env,
      ctx,
      'req-range-navigation',
      cors,
    )
    expect(rangeResponse.status).toBe(403)
    expect(await errorCode(rangeResponse)).toBe('captcha_required')

    const iframeResponse = await handleDownload(
      makeRequest(undefined, {
        headers: { Accept: 'text/html', 'Sec-Fetch-Dest': 'iframe' },
      }),
      env,
      ctx,
      'req-iframe',
      cors,
    )
    expect(iframeResponse.status).toBe(403)
    expect(await errorCode(iframeResponse)).toBe('captcha_required')
    expect(assetsFetch).not.toHaveBeenCalled()
  })

  it('falls back to JSON 403 when the verification app cannot be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(null, { status: 200, headers: { 'Content-Length': String(LARGE_SIZE) } }),
    ))
    stubCache(undefined)
    const assetsFetch = vi.fn(async () => new Response('missing', { status: 500 }))
    const env = { ASSETS: { fetch: assetsFetch }, TURNSTILE_SECRET_KEY: SECRET } as unknown as Env
    const { ctx } = createContext()

    const response = await handleDownload(
      makeRequest(undefined, { headers: { Accept: 'text/html', 'Sec-Fetch-Dest': 'document' } }),
      env,
      ctx,
      'req-page-failure',
      cors,
    )

    expect(response.status).toBe(403)
    expect(await errorCode(response)).toBe('captcha_required')
    expect(response.headers.get('X-Captcha-Required')).toBe('1')
  })
})

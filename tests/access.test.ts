import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createDownloadPassCookie,
  createSignedDownloadPath,
  DOWNLOAD_PASS_TTL_SECONDS,
  handleDownloadAccess,
  hasValidDownloadPass,
  parseSignedDownloadPath,
  verifySignedDownloadPath,
} from '../worker/access'
import type { Env } from '../worker/env'

const SECRET = 'test-turnstile-secret'
const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const baseEnv = { ASSETS: {}, TURNSTILE_SECRET_KEY: SECRET } as Env
const cors = { allowed: true }

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function makeRequest(options: {
  body?: unknown
  rawBody?: string
  contentType?: string
  ip?: string
  headers?: Record<string, string>
  url?: string
} = {}): Request {
  const headers = new Headers({
    'CF-Connecting-IP': options.ip ?? '203.0.113.10',
    ...options.headers,
  })
  const body = options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body))

  if (options.contentType !== undefined) {
    headers.set('Content-Type', options.contentType)
  } else if (body !== undefined) {
    headers.set('Content-Type', 'application/json')
  }

  return new Request(options.url ?? 'https://proxy.example/api/download-access', {
    method: 'POST',
    headers,
    body,
  })
}

function probeResponse(size: number | null, status = 200): Response {
  const headers: Record<string, string> = {}

  if (size !== null) {
    headers['Content-Length'] = String(size)
  }

  return new Response(null, { status, headers })
}

async function bodyOf(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>
}

describe('download pass cookie', () => {
  it('issues an HttpOnly pass bound to the client IP', async () => {
    const cookie = await createDownloadPassCookie(
      new Request('https://proxy.example/api/download-access', {
        headers: { 'CF-Connecting-IP': '203.0.113.7' },
      }),
      baseEnv,
    )

    expect(cookie).toContain('void_download_pass=')
    expect(cookie).toContain('Path=/')
    expect(cookie).toContain(`Max-Age=${DOWNLOAD_PASS_TTL_SECONDS}`)
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('; Secure')

    const pair = cookie!.split(';', 1)[0]!
    const valid = new Request('https://proxy.example/github.com/acme/repo/archive/main.zip', {
      headers: { Cookie: pair, 'CF-Connecting-IP': '203.0.113.7' },
    })
    const otherIp = new Request('https://proxy.example/github.com/acme/repo/archive/main.zip', {
      headers: { Cookie: pair, 'CF-Connecting-IP': '203.0.113.8' },
    })

    expect(await hasValidDownloadPass(valid, baseEnv)).toBe(true)
    expect(await hasValidDownloadPass(otherIp, baseEnv)).toBe(false)
  })

  it('rejects tampered, malformed, expired, and unconfigured passes', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))

    const issued = await createDownloadPassCookie(
      new Request('https://proxy.example/api/download-access', {
        headers: { 'CF-Connecting-IP': '203.0.113.7' },
      }),
      baseEnv,
    )
    const pair = issued!.split(';', 1)[0]!
    const tampered = `${pair.slice(0, -1)}${pair.endsWith('0') ? '1' : '0'}`
    const requestWith = (cookie: string) =>
      new Request('https://proxy.example/github.com/acme/repo/archive/main.zip', {
        headers: { Cookie: cookie, 'CF-Connecting-IP': '203.0.113.7' },
      })

    expect(await hasValidDownloadPass(requestWith(pair), baseEnv)).toBe(true)
    expect(await hasValidDownloadPass(requestWith(tampered), baseEnv)).toBe(false)
    expect(await hasValidDownloadPass(requestWith('1800000000.nothex'), baseEnv)).toBe(false)
    expect(await hasValidDownloadPass(requestWith('garbage'), baseEnv)).toBe(false)
    expect(
      await hasValidDownloadPass(requestWith(pair), {
        ...baseEnv,
        TURNSTILE_SECRET_KEY: undefined,
      }),
    ).toBe(false)

    vi.setSystemTime(Date.now() + (DOWNLOAD_PASS_TTL_SECONDS + 1) * 1000)
    expect(await hasValidDownloadPass(requestWith(pair), baseEnv)).toBe(false)
  })

  it('does not issue a pass without a Turnstile secret', async () => {
    const cookie = await createDownloadPassCookie(
      new Request('https://proxy.example/api/download-access'),
      { ASSETS: {} } as Env,
    )

    expect(cookie).toBeNull()
  })
})

describe('signed download path', () => {
  const proxyPath = '/github.com/acme/repo/releases/download/v1.0.0/app.zip'

  it('creates an IP-bound, query-free path that verifies for a cookie-less downloader', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    const issued = new Request('https://proxy.example/api/download-access', {
      headers: { 'CF-Connecting-IP': '203.0.113.10' },
    })
    const signed = await createSignedDownloadPath(issued, baseEnv, proxyPath)

    expect(signed).toMatch(/^\/__download\/\d+\.[a-f0-9]{64}\/github\.com\//)
    expect(signed).not.toContain('?')
    expect(parseSignedDownloadPath(signed!)).toMatchObject({ proxyPath })

    const validRequest = new Request(`https://proxy.example${signed}`, {
      headers: { 'CF-Connecting-IP': '203.0.113.10' },
    })
    const verified = await verifySignedDownloadPath(validRequest, baseEnv, signed!)

    expect(verified?.proxyPath).toBe(proxyPath)
    expect(verified?.source.fetchUrl).toBe('https://github.com/acme/repo/releases/download/v1.0.0/app.zip')

    const wrongIp = await verifySignedDownloadPath(
      new Request(`https://proxy.example${signed}`, {
        headers: { 'CF-Connecting-IP': '203.0.113.11' },
      }),
      baseEnv,
      signed!,
    )
    expect(wrongIp).toBeNull()

    const tampered = signed!.replace('/app.zip', '/other.zip')
    expect(
      await verifySignedDownloadPath(
        new Request(`https://proxy.example${tampered}`, {
          headers: { 'CF-Connecting-IP': '203.0.113.10' },
        }),
        baseEnv,
        tampered,
      ),
    ).toBeNull()

    vi.setSystemTime(Date.now() + (DOWNLOAD_PASS_TTL_SECONDS + 1) * 1000)
    expect(await verifySignedDownloadPath(validRequest, baseEnv, signed!)).toBeNull()
  })

  it('rejects unsafe paths, query strings, and missing secrets', async () => {
    const request = new Request('https://proxy.example/api/download-access', {
      headers: { 'CF-Connecting-IP': '203.0.113.10' },
    })

    expect(parseSignedDownloadPath('/__download/no-path')).toBeNull()
    expect(parseSignedDownloadPath('/__download/123.abc/https://evil.example/file.zip')).toBeNull()
    expect(await createSignedDownloadPath(request, baseEnv, `${proxyPath}?download=1`)).toBeNull()
    expect(await createSignedDownloadPath(request, baseEnv, 'https://github.com/acme/repo/archive/main.zip')).toBeNull()
    expect(await createSignedDownloadPath(request, { ASSETS: {} } as Env, proxyPath)).toBeNull()
  })
})

describe('handleDownloadAccess', () => {
  it('does not require a pass for files at or below the threshold', async () => {
    const fetchMock = vi.fn(async () => probeResponse(50 * 1024 * 1024))
    vi.stubGlobal('fetch', fetchMock)

    const response = await handleDownloadAccess(
      makeRequest({
        body: { url: '/github.com/acme/repo/archive/main.zip?download=1&token=ignored' },
      }),
      baseEnv,
      'req-threshold',
      cors,
    )

    expect(response.status).toBe(200)
    expect(await bodyOf(response)).toEqual({
      ok: true,
      size: 52_428_800,
      captchaRequired: false,
      verified: false,
      captchaConfigured: true,
      thresholdBytes: 52_428_800,
      downloadPath: '/github.com/acme/repo/archive/main.zip',
    })
    expect(response.headers.get('Set-Cookie')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://github.com/acme/repo/archive/main.zip',
      expect.objectContaining({ method: 'HEAD', redirect: 'manual' }),
    )
  })

  it('requires a pass above the threshold but does not issue one without a token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => probeResponse(60_000_000)))

    const response = await handleDownloadAccess(
      makeRequest({ body: { url: '/github.com/acme/repo/releases/download/v1.0.0/app.zip' } }),
      baseEnv,
      'req-large',
      cors,
    )

    expect(response.status).toBe(200)
    expect(await bodyOf(response)).toMatchObject({
      ok: true,
      size: 60_000_000,
      captchaRequired: true,
      verified: false,
      captchaConfigured: true,
      downloadPath: null,
    })
    expect(response.headers.get('Set-Cookie')).toBeNull()
  })

  it('requires a pass when the upstream size is unknown', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => probeResponse(null)))

    const response = await handleDownloadAccess(
      makeRequest({ body: { url: '/github.com/acme/repo/archive/main.zip' } }),
      baseEnv,
      'req-unknown',
      cors,
    )

    expect(response.status).toBe(200)
    expect(await bodyOf(response)).toMatchObject({
      ok: true,
      size: null,
      captchaRequired: true,
      verified: false,
      downloadPath: null,
    })
  })

  it('verifies Turnstile, checks its action, and issues the signed pass', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = []
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : input.toString()
      calls.push({ url, init })

      if (url === VERIFY_URL) {
        return new Response(JSON.stringify({ success: true, action: 'download', hostname: 'proxy.example' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }

      return probeResponse(60_000_000)
    })
    vi.stubGlobal('fetch', fetchMock)

    const response = await handleDownloadAccess(
      makeRequest({
        body: {
          url: '/github.com/acme/repo/releases/download/v1.0.0/app.zip',
          turnstileToken: 'turnstile-token',
        },
        ip: '203.0.113.10',
      }),
      baseEnv,
      'req-verify',
      cors,
    )

    expect(response.status).toBe(200)
    const body = await bodyOf(response)
    expect(body).toMatchObject({
      ok: true,
      captchaRequired: true,
      verified: true,
      captchaConfigured: true,
    })

    const downloadPath = body.downloadPath as string
    expect(downloadPath).toMatch(/^\/__download\/\d+\.[a-f0-9]{64}\/github\.com\/acme\/repo\/releases\/download\/v1\.0\.0\/app\.zip$/)
    expect(downloadPath).not.toContain('?')
    expect(
      await verifySignedDownloadPath(
        new Request(`https://proxy.example${downloadPath}`, {
          headers: { 'CF-Connecting-IP': '203.0.113.10' },
        }),
        baseEnv,
        downloadPath,
      ),
    ).toMatchObject({ proxyPath: '/github.com/acme/repo/releases/download/v1.0.0/app.zip' })

    const setCookie = response.headers.get('Set-Cookie')
    expect(setCookie).toContain('void_download_pass=')
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('; Secure')

    const pair = setCookie!.split(';', 1)[0]!
    expect(
      await hasValidDownloadPass(
        new Request('https://proxy.example/github.com/acme/repo/releases/download/v1.0.0/app.zip', {
          headers: { Cookie: pair, 'CF-Connecting-IP': '203.0.113.10' },
        }),
        baseEnv,
      ),
    ).toBe(true)

    const verifiedCall = calls.find((call) => call.url === VERIFY_URL)
    expect(verifiedCall).toBeDefined()
    expect(verifiedCall?.init?.method).toBe('POST')
    expect(verifiedCall?.init?.body).toBeInstanceOf(URLSearchParams)
    const form = verifiedCall?.init?.body as URLSearchParams
    expect(form.get('secret')).toBe(SECRET)
    expect(form.get('response')).toBe('turnstile-token')
    expect(form.get('remoteip')).toBe('203.0.113.10')
  })

  it('rejects a Turnstile token with the wrong action', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = input instanceof Request ? input.url : input.toString()
        if (url === VERIFY_URL) {
          return new Response(JSON.stringify({ success: true, action: 'login' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return probeResponse(60_000_000)
      }),
    )

    const response = await handleDownloadAccess(
      makeRequest({
        body: {
          url: '/github.com/acme/repo/releases/download/v1.0.0/app.zip',
          turnstileToken: 'wrong-action-token',
        },
      }),
      baseEnv,
      'req-bad-action',
      cors,
    )

    expect(response.status).toBe(403)
    expect(await bodyOf(response)).toMatchObject({
      ok: false,
      error: { code: 'captcha_failed' },
    })
    expect(response.headers.get('Set-Cookie')).toBeNull()
  })

  it('issues a signed download path when a valid pass cookie already exists', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => probeResponse(60_000_000)))
    const cookie = (await createDownloadPassCookie(
      new Request('https://proxy.example/api/download-access', {
        headers: { 'CF-Connecting-IP': '203.0.113.10' },
      }),
      baseEnv,
    ))!
    const pair = cookie.split(';', 1)[0]!

    const response = await handleDownloadAccess(
      makeRequest({
        body: { url: '/github.com/acme/repo/releases/download/v1.0.0/app.zip' },
        headers: { Cookie: pair },
      }),
      baseEnv,
      'req-existing-pass',
      cors,
    )

    const body = await bodyOf(response)
    expect(response.status).toBe(200)
    expect(body).toMatchObject({
      captchaRequired: true,
      verified: true,
    })
    expect(body.downloadPath).toMatch(/^\/__download\/\d+\.[a-f0-9]{64}\/github\.com\//)
    expect(response.headers.get('Set-Cookie')).toBeNull()
  })

  it('rejects a Turnstile token issued for another hostname', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = input instanceof Request ? input.url : input.toString()
        if (url === VERIFY_URL) {
          return new Response(
            JSON.stringify({ success: true, action: 'download', hostname: 'other.example' }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          )
        }
        return probeResponse(60_000_000)
      }),
    )

    const response = await handleDownloadAccess(
      makeRequest({
        body: {
          url: '/github.com/acme/repo/releases/download/v1.0.0/app.zip',
          turnstileToken: 'wrong-hostname-token',
        },
      }),
      baseEnv,
      'req-bad-host',
      cors,
    )

    expect(response.status).toBe(403)
    expect(await bodyOf(response)).toMatchObject({
      ok: false,
      error: { code: 'captcha_failed' },
    })
    expect(response.headers.get('Set-Cookie')).toBeNull()
  })

  it('fails closed when Turnstile is not configured', async () => {
    const fetchMock = vi.fn(async () => probeResponse(60_000_000))
    vi.stubGlobal('fetch', fetchMock)
    const env = { ASSETS: {} } as Env

    const withoutToken = await handleDownloadAccess(
      makeRequest({ body: { url: '/github.com/acme/repo/releases/download/v1.0.0/app.zip' } }),
      env,
      'req-unconfigured-1',
      cors,
    )
    expect(withoutToken.status).toBe(200)
    expect(await bodyOf(withoutToken)).toMatchObject({
      captchaRequired: true,
      captchaConfigured: false,
    })

    const withToken = await handleDownloadAccess(
      makeRequest({
        body: {
          url: '/github.com/acme/repo/releases/download/v1.0.0/app.zip',
          turnstileToken: 'token',
        },
      }),
      env,
      'req-unconfigured-2',
      cors,
    )
    expect(withToken.status).toBe(503)
    expect(await bodyOf(withToken)).toMatchObject({
      ok: false,
      error: { code: 'captcha_not_configured' },
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not probe upstream for restricted GitHub API metadata', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const response = await handleDownloadAccess(
      makeRequest({ body: { url: '/api.github.com/repos/acme/repo' } }),
      baseEnv,
      'req-api',
      cors,
    )

    expect(response.status).toBe(200)
    expect(await bodyOf(response)).toMatchObject({
      size: null,
      captchaRequired: false,
      verified: false,
      downloadPath: '/api.github.com/repos/acme/repo',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects invalid, non-proxyable, and oversized input without upstream requests', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const badHost = await handleDownloadAccess(
      makeRequest({ body: { url: 'https://evil.example/acme/repo/archive/main.zip' } }),
      baseEnv,
      'req-host',
      cors,
    )
    expect(badHost.status).toBe(400)
    expect(await bodyOf(badHost)).toMatchObject({ error: { code: 'host_not_allowed' } })

    const repoPage = await handleDownloadAccess(
      makeRequest({ body: { url: 'https://github.com/acme/repo' } }),
      baseEnv,
      'req-page',
      cors,
    )
    expect(repoPage.status).toBe(400)
    expect(await bodyOf(repoPage)).toMatchObject({ error: { code: 'not_a_download' } })

    const invalidJson = await handleDownloadAccess(
      makeRequest({ rawBody: '{' }),
      baseEnv,
      'req-json',
      cors,
    )
    expect(invalidJson.status).toBe(400)
    expect(await bodyOf(invalidJson)).toMatchObject({ error: { code: 'invalid_json' } })

    const arrayBody = await handleDownloadAccess(
      makeRequest({ body: [] }),
      baseEnv,
      'req-array',
      cors,
    )
    expect(arrayBody.status).toBe(400)
    expect(await bodyOf(arrayBody)).toMatchObject({ error: { code: 'invalid_request' } })

    const invalidToken = await handleDownloadAccess(
      makeRequest({
        body: {
          url: '/github.com/acme/repo/archive/main.zip',
          turnstileToken: 123,
        },
      }),
      baseEnv,
      'req-token-type',
      cors,
    )
    expect(invalidToken.status).toBe(400)
    expect(await bodyOf(invalidToken)).toMatchObject({ error: { code: 'captcha_token_invalid' } })

    const wrongType = await handleDownloadAccess(
      makeRequest({ body: { url: '/github.com/acme/repo/archive/main.zip' }, contentType: 'text/plain' }),
      baseEnv,
      'req-type',
      cors,
    )
    expect(wrongType.status).toBe(415)
    expect(await bodyOf(wrongType)).toMatchObject({ error: { code: 'unsupported_media_type' } })

    const oversized = await handleDownloadAccess(
      makeRequest({ body: { url: '/github.com/acme/repo/archive/main.zip', padding: 'x'.repeat(9000) } }),
      baseEnv,
      'req-large-body',
      cors,
    )
    expect(oversized.status).toBe(413)
    expect(await bodyOf(oversized)).toMatchObject({ error: { code: 'request_too_large' } })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

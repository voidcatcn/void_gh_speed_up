import { describe, expect, it } from 'vitest'
import type { Env } from '../worker/env'
import {
  applyCors,
  applyPageSecurity,
  corsPreflightResponse,
  etagMatches,
  parseContentLength,
  resolveCors,
  safeContentDisposition,
} from '../worker/http'

const env = { ASSETS: {} } as Env

describe('safeContentDisposition', () => {
  it('creates an attachment header with an RFC 5987 filename', () => {
    const value = safeContentDisposition('发布 包.zip', 'download.bin')

    expect(value).toContain('attachment;')
    expect(value).toContain("filename*=UTF-8''")
    expect(value).not.toContain('\r')
    expect(value).not.toContain('\n')
  })

  it('neutralizes quotes and control characters', () => {
    const value = safeContentDisposition('bad"\r\nname.zip', 'download.bin')

    expect(value).not.toContain('\r')
    expect(value).not.toContain('\n')
    expect(value).not.toContain('bad"')
  })
})

describe('HTTP cache helpers', () => {
  it('matches strong and weak ETags in a list', () => {
    expect(etagMatches('"abc", W/"def"', '"def"')).toBe(true)
    expect(etagMatches('W/"abc"', 'W/"abc"')).toBe(true)
    expect(etagMatches('"other"', '"abc"')).toBe(false)
    expect(etagMatches('*', '"abc"')).toBe(true)
  })

  it('parses only valid non-negative content lengths', () => {
    expect(parseContentLength(new Headers({ 'Content-Length': '123' }))).toBe(123)
    expect(parseContentLength(new Headers({ 'Content-Length': '-1' }))).toBeNull()
    expect(parseContentLength(new Headers({ 'Content-Length': '1.5' }))).toBeNull()
  })
})

describe('resolveCors', () => {
  it('allows same-origin requests', () => {
    const request = new Request('https://proxy.example/gh/test', {
      headers: { Origin: 'https://proxy.example' },
    })

    expect(resolveCors(request, env)).toEqual({ allowed: true, origin: 'https://proxy.example' })
  })

  it('rejects unknown browser origins by default', () => {
    const request = new Request('https://proxy.example/api/health', {
      headers: { Origin: 'https://evil.example' },
    })

    expect(resolveCors(request, env).allowed).toBe(false)
  })

  it('advertises the correct CORS preflight methods for downloads and access POST', () => {
    const download = corsPreflightResponse({ allowed: true, origin: 'https://app.example' })
    expect(download.status).toBe(204)
    expect(download.headers.get('Access-Control-Allow-Methods')).toBe('GET, HEAD, OPTIONS')
    expect(download.headers.get('Access-Control-Allow-Headers')).toContain('Range')
    expect(download.headers.get('Access-Control-Expose-Headers')).toContain('X-Captcha-Required')

    const access = corsPreflightResponse({ allowed: true, origin: 'https://app.example' }, true)
    expect(access.headers.get('Allow')).toBe('POST, OPTIONS')
    expect(access.headers.get('Access-Control-Allow-Methods')).toBe('POST, OPTIONS')
    expect(access.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type, Accept')
  })

  it('exposes the CAPTCHA response header to allowed cross-origin clients', () => {
    const headers = new Headers()
    applyCors(headers, { allowed: true, origin: 'https://app.example' })
    expect(headers.get('Access-Control-Expose-Headers')).toContain('X-Captcha-Required')
  })

  it('sets a Turnstile-compatible CSP for the direct verification page', () => {
    const headers = new Headers()
    applyPageSecurity(headers)

    expect(headers.get('Content-Security-Policy')).toContain("script-src 'self' https://challenges.cloudflare.com")
    expect(headers.get('Content-Security-Policy')).toContain('frame-src https://challenges.cloudflare.com')
    expect(headers.get('X-Frame-Options')).toBe('DENY')
    expect(headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin')
  })
})

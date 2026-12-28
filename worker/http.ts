import type { ApiErrorBody } from '../shared/types'
import type { Env } from './env'
import { getAllowedOrigins } from './env'

const COMMON_SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
}

const PAGE_CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests"

export interface CorsContext {
  allowed: boolean
  origin?: string
}

export function resolveCors(request: Request, env: Env): CorsContext {
  const origin = request.headers.get('Origin')

  if (!origin) {
    return { allowed: true }
  }

  const requestOrigin = new URL(request.url).origin
  const allowed = origin === requestOrigin || getAllowedOrigins(env).includes(origin)

  return allowed ? { allowed: true, origin } : { allowed: false, origin }
}

export function applyCors(headers: Headers, cors: CorsContext): void {
  if (!cors.origin || !cors.allowed) {
    return
  }

  headers.set('Access-Control-Allow-Origin', cors.origin)
  headers.set('Vary', 'Origin')
  headers.set('Cross-Origin-Resource-Policy', 'cross-origin')
  headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, ETag, CF-Cache-Status, X-GH-Proxy-Cache, X-Captcha-Required, X-Request-Id')
}

export function applyCommonSecurity(headers: Headers): void {
  for (const [name, value] of Object.entries(COMMON_SECURITY_HEADERS)) {
    headers.set(name, value)
  }
}

export function applyPageSecurity(headers: Headers): void {
  applyCommonSecurity(headers)
  headers.set('Content-Security-Policy', PAGE_CONTENT_SECURITY_POLICY)
  headers.set('Cross-Origin-Resource-Policy', 'same-origin')
}

export function withRequestId(headers: Headers, requestId: string): Headers {
  headers.set('X-Request-Id', requestId)
  return headers
}

export function corsPreflightResponse(cors: CorsContext, allowPost = false): Response {
  const methods = allowPost ? 'POST, OPTIONS' : 'GET, HEAD, OPTIONS'
  const headers = new Headers({
    Allow: methods,
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': allowPost
      ? 'Content-Type, Accept'
      : 'Range, If-None-Match, If-Modified-Since, If-Range, Accept',
    'Access-Control-Max-Age': '86400',
  })

  headers.set('Cache-Control', 'public, max-age=86400')
  applyCors(headers, cors)
  applyCommonSecurity(headers)
  return new Response(null, { status: 204, headers })
}

export function jsonResponse(
  body: unknown,
  init: { status?: number; requestId: string; cors: CorsContext; cacheControl?: string; extraHeaders?: HeadersInit },
): Response {
  const headers = new Headers(init.extraHeaders)

  headers.set('Content-Type', 'application/json; charset=utf-8')
  headers.set('Cache-Control', init.cacheControl ?? 'no-store')
  if (!headers.has('X-GH-Proxy-Cache')) {
    headers.set('X-GH-Proxy-Cache', 'BYPASS')
  }
  headers.set('Cross-Origin-Resource-Policy', 'same-origin')
  applyCors(headers, init.cors)
  applyCommonSecurity(headers)
  withRequestId(headers, init.requestId)

  return new Response(JSON.stringify(body), { status: init.status ?? 200, headers })
}

export function apiError(
  status: number,
  code: string,
  message: string,
  requestId: string,
  cors: CorsContext,
  extraHeaders?: HeadersInit,
): Response {
  const body: ApiErrorBody = { ok: false, error: { code, message } }
  return jsonResponse(body, { status, requestId, cors, extraHeaders })
}

export function methodNotAllowed(
  requestId: string,
  cors: CorsContext,
  allow = 'GET, HEAD, OPTIONS',
): Response {
  return apiError(405, 'method_not_allowed', '此接口不接受当前请求方法。', requestId, cors, {
    Allow: allow,
  })
}

export function safeContentDisposition(fileName: string | undefined, fallback: string): string {
  const original = (fileName || fallback).trim().slice(0, 180) || fallback
  const normalized = original.normalize('NFKC')
  const ascii = normalized
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/["\\]/g, '_')
    .replace(/[\r\n]/g, '_')
  const encoded = encodeURIComponent(normalized).replace(/['()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  )

  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`
}

export function parseContentLength(headers: Headers): number | null {
  const raw = headers.get('Content-Length')

  if (!raw || !/^\d+$/.test(raw)) {
    return null
  }

  const value = Number.parseInt(raw, 10)
  return Number.isSafeInteger(value) && value >= 0 ? value : null
}

export function etagMatches(ifNoneMatch: string, etag: string): boolean {
  if (ifNoneMatch.trim() === '*') {
    return true
  }

  const normalizedEtag = etag.replace(/^W\//, '')
  return ifNoneMatch.split(',').some((candidate) => candidate.trim().replace(/^W\//, '') === normalizedEtag)
}

export function logFailure(requestId: string, code: string, error: unknown): void {
  const name = error instanceof Error ? error.name : 'UnknownError'
  console.error(JSON.stringify({ level: 'error', requestId, code, error: name }))
}

import {
  buildProxyPath,
  GitHubSourceError,
  normalizeGitHubInput,
  parseHttpsPrefixedPath,
  parseMirrorPath,
} from '../shared/github-source'
import type { ResolvedSource } from '../shared/types'
import { probeUpstream } from './download-probe'
import { getRuntimeConfig, type Env } from './env'
import {
  apiError,
  type CorsContext,
  jsonResponse,
  logFailure,
  methodNotAllowed,
  parseContentLength,
} from './http'
import { UpstreamError } from './upstream'

const ACCESS_BODY_LIMIT = 8 * 1024
const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const TURNSTILE_TIMEOUT_MS = 8_000
const PASS_COOKIE_NAME = 'void_download_pass'
export const DOWNLOAD_PASS_TTL_SECONDS = 15 * 60
export const SIGNED_DOWNLOAD_PREFIX = '/__download/'

class AccessError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'AccessError'
    this.status = status
    this.code = code
  }
}

interface AccessRequest {
  input: string
  turnstileToken?: string
}

interface TurnstileSiteverifyResult {
  success?: boolean
  action?: string
  hostname?: string
}

function bytesToHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function hexToBytes(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[a-f0-9]{64}$/i.test(value)) {
    return null
  }

  const output = new Uint8Array(value.length / 2)

  for (let index = 0; index < output.length; index += 1) {
    output[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16)
  }

  return output
}

function clientIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP')?.trim() || 'local'
}

function passPayload(expiresAt: number, ip: string) {
  return new TextEncoder().encode(`void-download-pass:v1:${expiresAt}:${ip}`)
}

function signedDownloadPayload(expiresAt: number, ip: string, proxyPath: string) {
  return new TextEncoder().encode(`void-download-url:v1:${expiresAt}:${ip}:${proxyPath}`)
}

function validExpiry(expiresAt: number, now: number): boolean {
  return Number.isSafeInteger(expiresAt) && expiresAt > now && expiresAt <= now + DOWNLOAD_PASS_TTL_SECONDS + 60
}

async function importPassKey(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage],
  )
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('Cookie')

  if (!header) {
    return null
  }

  for (const part of header.split(';')) {
    const separator = part.indexOf('=')

    if (separator > 0 && part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim()
    }
  }

  return null
}

export async function createDownloadPassCookie(
  request: Request,
  env: Env,
  expiresAt = Math.floor(Date.now() / 1000) + DOWNLOAD_PASS_TTL_SECONDS,
): Promise<string | null> {
  if (!env.TURNSTILE_SECRET_KEY) {
    return null
  }

  const key = await importPassKey(env.TURNSTILE_SECRET_KEY, 'sign')
  const signature = await crypto.subtle.sign('HMAC', key, passPayload(expiresAt, clientIp(request)))
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''

  return `${PASS_COOKIE_NAME}=${expiresAt}.${bytesToHex(signature)}; Path=/; Max-Age=${DOWNLOAD_PASS_TTL_SECONDS}; HttpOnly; SameSite=Lax${secure}`
}

export async function getDownloadPassExpiry(request: Request, env: Env): Promise<number | null> {
  if (!env.TURNSTILE_SECRET_KEY) {
    return null
  }

  const cookie = readCookie(request, PASS_COOKIE_NAME)
  const match = cookie ? /^(\d{1,12})\.([a-f0-9]{64})$/i.exec(cookie) : null

  if (!match) {
    return null
  }

  const expiresAt = Number.parseInt(match[1]!, 10)
  const signature = hexToBytes(match[2]!)
  const now = Math.floor(Date.now() / 1000)

  if (!signature || !validExpiry(expiresAt, now)) {
    return null
  }

  try {
    const key = await importPassKey(env.TURNSTILE_SECRET_KEY, 'verify')
    const valid = await crypto.subtle.verify('HMAC', key, signature, passPayload(expiresAt, clientIp(request)))
    return valid ? expiresAt : null
  } catch {
    return null
  }
}

export async function hasValidDownloadPass(request: Request, env: Env): Promise<boolean> {
  return (await getDownloadPassExpiry(request, env)) !== null
}

export interface SignedDownloadRoute {
  token: string
  proxyPath: string
}

export function parseSignedDownloadPath(pathname: string): SignedDownloadRoute | null {
  if (!pathname.startsWith(SIGNED_DOWNLOAD_PREFIX)) {
    return null
  }

  const rest = pathname.slice(SIGNED_DOWNLOAD_PREFIX.length)
  const separator = rest.indexOf('/')

  if (separator <= 0) {
    return null
  }

  const token = rest.slice(0, separator)
  const proxyPath = rest.slice(separator)

  return parseMirrorPath(proxyPath) ? { token, proxyPath } : null
}

export async function createSignedDownloadPath(
  request: Request,
  env: Env,
  proxyPath: string,
  expiresAt = Math.floor(Date.now() / 1000) + DOWNLOAD_PASS_TTL_SECONDS,
): Promise<string | null> {
  if (!env.TURNSTILE_SECRET_KEY || !proxyPath.startsWith('/') || proxyPath.startsWith('//')) {
    return null
  }

  if (proxyPath.includes('?') || proxyPath.includes('#')) {
    return null
  }

  const target = parseMirrorPath(proxyPath)

  if (!target) {
    return null
  }

  try {
    const source = normalizeGitHubInput(target)

    if (!source.proxyable || buildProxyPath(source.inputUrl) !== proxyPath) {
      return null
    }
  } catch {
    return null
  }

  if (!validExpiry(expiresAt, Math.floor(Date.now() / 1000))) {
    return null
  }

  const key = await importPassKey(env.TURNSTILE_SECRET_KEY, 'sign')
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    signedDownloadPayload(expiresAt, clientIp(request), proxyPath),
  )

  return `${SIGNED_DOWNLOAD_PREFIX}${expiresAt}.${bytesToHex(signature)}${proxyPath}`
}

export async function verifySignedDownloadPath(
  request: Request,
  env: Env,
  pathname: string,
): Promise<{ source: ResolvedSource; proxyPath: string } | null> {
  if (!env.TURNSTILE_SECRET_KEY) {
    return null
  }

  const route = parseSignedDownloadPath(pathname)

  if (!route) {
    return null
  }

  const match = /^(\d{1,12})\.([a-f0-9]{64})$/i.exec(route.token)

  if (!match) {
    return null
  }

  const expiresAt = Number.parseInt(match[1]!, 10)
  const signature = hexToBytes(match[2]!)

  if (!signature || !validExpiry(expiresAt, Math.floor(Date.now() / 1000))) {
    return null
  }

  try {
    const key = await importPassKey(env.TURNSTILE_SECRET_KEY, 'verify')
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      signature,
      signedDownloadPayload(expiresAt, clientIp(request), route.proxyPath),
    )

    if (!valid) {
      return null
    }

    const target = parseMirrorPath(route.proxyPath)

    if (!target) {
      return null
    }

    const source = normalizeGitHubInput(target)

    if (!source.proxyable || buildProxyPath(source.inputUrl) !== route.proxyPath) {
      return null
    }

    return { source, proxyPath: route.proxyPath }
  } catch {
    return null
  }
}

async function verifyTurnstileToken(token: string, request: Request, env: Env): Promise<boolean> {
  if (!env.TURNSTILE_SECRET_KEY) {
    return false
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TURNSTILE_TIMEOUT_MS)

  try {
    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        secret: env.TURNSTILE_SECRET_KEY,
        response: token,
        remoteip: clientIp(request),
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      await response.body?.cancel()
      return false
    }

    const result = (await response.json()) as TurnstileSiteverifyResult
    const hostname = typeof result.hostname === 'string' ? result.hostname.trim().toLowerCase() : ''
    const expectedHostname = new URL(request.url).hostname.toLowerCase()
    return result.success === true && result.action === 'download' && (!hostname || hostname === expectedHostname)
  } catch {
    return false
  } finally {
    clearTimeout(timeout)
  }
}

async function readLimitedText(request: Request): Promise<string> {
  if (!request.body) {
    return ''
  }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let received = 0

  try {
    while (true) {
      const { done, value } = await reader.read()

      if (done) {
        break
      }

      if (!value) {
        continue
      }

      received += value.byteLength

      if (received > ACCESS_BODY_LIMIT) {
        await reader.cancel('Request body exceeds limit').catch(() => undefined)
        throw new AccessError(413, 'request_too_large', '请求正文超过安全上限。')
      }

      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  if (chunks.length === 0) {
    return ''
  }

  if (chunks.length === 1) {
    return new TextDecoder().decode(chunks[0])
  }

  const output = new Uint8Array(received)
  let offset = 0

  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }

  return new TextDecoder().decode(output)
}

async function readAccessRequest(request: Request): Promise<AccessRequest> {
  const contentType = request.headers.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase()

  if (contentType !== 'application/json') {
    throw new AccessError(415, 'unsupported_media_type', '请求必须使用 application/json。')
  }

  const contentLength = parseContentLength(request.headers)

  if (contentLength !== null && contentLength > ACCESS_BODY_LIMIT) {
    throw new AccessError(413, 'request_too_large', '请求正文超过安全上限。')
  }

  const text = await readLimitedText(request)

  let raw: unknown

  try {
    raw = JSON.parse(text) as unknown
  } catch {
    throw new AccessError(400, 'invalid_json', '请求正文不是有效 JSON。')
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AccessError(400, 'invalid_request', '请求正文格式不合法。')
  }

  const body = raw as Record<string, unknown>
  const input = typeof body.url === 'string' ? body.url.trim() : ''

  if (!input || input.length > 4096) {
    throw new AccessError(400, 'url_required', '请提供有效的 GitHub URL 或镜像路径。')
  }

  let turnstileToken: string | undefined

  if (body.turnstileToken !== undefined) {
    if (typeof body.turnstileToken !== 'string' || body.turnstileToken.length > 2048) {
      throw new AccessError(400, 'captcha_token_invalid', 'Cloudflare 验证令牌格式不合法。')
    }

    turnstileToken = body.turnstileToken.trim() || undefined
  }

  return { input, turnstileToken }
}

function parseAccessSource(input: string): ResolvedSource {
  const target = input.startsWith('/')
    ? parseMirrorPath(input) ?? parseHttpsPrefixedPath(input)
    : input

  if (!target) {
    throw new GitHubSourceError('invalid_url', '镜像路径不合法。')
  }

  const source = normalizeGitHubInput(target)

  if (!source.proxyable) {
    throw new GitHubSourceError('not_a_download', '此链接不是可直接下载的文件。')
  }

  return source
}

export async function handleDownloadAccess(
  request: Request,
  env: Env,
  requestId: string,
  cors: CorsContext,
): Promise<Response> {
  if (request.method !== 'POST') {
    return methodNotAllowed(requestId, cors, 'POST, OPTIONS')
  }

  try {
    const input = await readAccessRequest(request)
    const source = parseAccessSource(input.input)
    const thresholdBytes = getRuntimeConfig(env).captchaThresholdBytes
    const captchaConfigured = Boolean(env.TURNSTILE_SECRET_KEY)
    const canonicalPath = buildProxyPath(source.inputUrl)

    if (source.kind === 'api') {
      return jsonResponse(
        {
          ok: true,
          size: null,
          captchaRequired: false,
          verified: false,
          captchaConfigured,
          thresholdBytes,
          downloadPath: canonicalPath,
        },
        { requestId, cors },
      )
    }

    const probe = await probeUpstream(source)
    const size = probe?.size ?? null
    const captchaRequired = size === null || size > thresholdBytes
    let passExpiry = captchaRequired ? await getDownloadPassExpiry(request, env) : null
    let verified = passExpiry !== null
    let downloadPath: string | null = captchaRequired ? null : canonicalPath
    let setCookie: string | undefined

    if (captchaRequired && !verified && input.turnstileToken) {
      if (!captchaConfigured) {
        throw new AccessError(503, 'captcha_not_configured', 'Cloudflare Turnstile 尚未配置。')
      }

      if (!(await verifyTurnstileToken(input.turnstileToken, request, env))) {
        throw new AccessError(403, 'captcha_failed', 'Cloudflare 验证失败，请重试。')
      }

      const expiresAt = Math.floor(Date.now() / 1000) + DOWNLOAD_PASS_TTL_SECONDS
      setCookie = (await createDownloadPassCookie(request, env, expiresAt)) ?? undefined

      if (!setCookie) {
        throw new AccessError(503, 'captcha_not_configured', 'Cloudflare Turnstile 尚未配置。')
      }

      passExpiry = expiresAt
      verified = true
    }

    if (captchaRequired && verified && passExpiry !== null) {
      downloadPath = await createSignedDownloadPath(request, env, canonicalPath, passExpiry)
    }

    return jsonResponse(
      {
        ok: true,
        size,
        captchaRequired,
        verified,
        captchaConfigured,
        thresholdBytes,
        downloadPath,
      },
      {
        requestId,
        cors,
        extraHeaders: setCookie ? { 'Set-Cookie': setCookie } : undefined,
      },
    )
  } catch (error) {
    if (error instanceof GitHubSourceError) {
      return apiError(error.status, error.code, error.message, requestId, cors)
    }

    if (error instanceof AccessError) {
      return apiError(error.status, error.code, error.message, requestId, cors)
    }

    if (error instanceof UpstreamError) {
      logFailure(requestId, error.code, error)
      return apiError(502, 'upstream_rejected', 'GitHub 上游连接被安全策略拒绝。', requestId, cors)
    }

    logFailure(requestId, 'download_access_failed', error)
    return apiError(502, 'download_access_failed', '暂时无法检查下载权限，请稍后重试。', requestId, cors)
  }
}

import {
  buildProxyPath,
  buildCacheControl,
  buildCdnCacheControl,
  GitHubSourceError,
  normalizeGitHubInput,
  parseHttpsPrefixedPath,
  parseMirrorPath,
} from '../shared/github-source'
import type { ResolvedSource } from '../shared/types'
import {
  createSignedDownloadPath,
  getDownloadPassExpiry,
  parseSignedDownloadPath,
  SIGNED_DOWNLOAD_PREFIX,
  verifySignedDownloadPath,
} from './access'
import { matchCache, putCache, sourceCacheKey } from './cache'
import { probeUpstream, type UpstreamProbe } from './download-probe'
import { getRuntimeConfig, type Env } from './env'
import {
  apiError,
  applyCommonSecurity,
  applyCors,
  applyPageSecurity,
  type CorsContext,
  corsPreflightResponse,
  etagMatches,
  logFailure,
  methodNotAllowed,
  parseContentLength,
  safeContentDisposition,
  withRequestId,
} from './http'
import {
  fetchWithRedirects,
  makeUpstreamHeaders,
  UpstreamError,
  type RedirectedResponse,
} from './upstream'

class DownloadError extends Error {
  readonly status: number
  readonly code: string
  readonly headers?: HeadersInit

  constructor(status: number, code: string, message: string, headers?: HeadersInit) {
    super(message)
    this.name = 'DownloadError'
    this.status = status
    this.code = code
    this.headers = headers
  }
}

interface PartResult {
  ok: boolean
  data?: Uint8Array
  error?: unknown
}

const COPYABLE_HEADERS = [
  'Content-Type',
  'Content-Length',
  'Content-Range',
  'Content-Encoding',
  'Content-Language',
  'Accept-Ranges',
  'ETag',
  'Last-Modified',
]

function requestSourceUrl(request: Request): string {
  const url = new URL(request.url)

  if (url.pathname === '/gh' || url.pathname === '/gh/') {
    const source = url.searchParams.get('url')

    if (!source) {
      throw new DownloadError(400, 'source_required', '请在 url 参数中提供 GitHub 链接。')
    }

    return source
  }

  const mirrorSource = parseMirrorPath(url.pathname)

  if (mirrorSource) {
    return mirrorSource
  }

  const prefixedSource = parseHttpsPrefixedPath(url.pathname)

  if (prefixedSource) {
    return prefixedSource
  }

  if (!url.pathname.startsWith('/gh/')) {
    throw new DownloadError(404, 'not_found', '下载接口不存在。')
  }

  const rawValue = url.pathname.slice('/gh/'.length)

  if (!rawValue) {
    throw new DownloadError(400, 'source_required', '缺少 GitHub 下载链接。')
  }

  if (/^https?%3A/i.test(rawValue)) {
    try {
      return decodeURIComponent(rawValue)
    } catch {
      throw new DownloadError(400, 'invalid_encoding', '下载链接编码不合法。')
    }
  }

  return rawValue
}

function parseRangeHeader(value: string | null): string | null {
  if (!value) {
    return null
  }

  if (value.length > 80 || value.includes(',')) {
    throw new DownloadError(416, 'unsupported_range', '只支持单段字节 Range 请求。')
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(value.trim())

  if (!match || (!match[1] && !match[2])) {
    throw new DownloadError(416, 'invalid_range', 'Range 请求格式不合法。')
  }

  if (match[1] && match[2]) {
    if (match[1].length > 15 || match[2].length > 15) {
      throw new DownloadError(416, 'invalid_range', 'Range 请求范围过大。')
    }

    const start = Number.parseInt(match[1], 10)
    const end = Number.parseInt(match[2], 10)

    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) {
      throw new DownloadError(416, 'invalid_range', 'Range 请求范围不合法。')
    }
  }

  if (!match[1] && match[2].length > 15) {
    throw new DownloadError(416, 'invalid_range', 'Range 请求范围过大。')
  }

  return value.trim()
}

function safeIfRange(value: string | null): string | null {
  if (!value || value.length > 200 || /[\r\n]/.test(value)) {
    return null
  }

  return value
}

function copyUpstreamHeaders(
  source: ResolvedSource,
  upstream: Headers,
  cors: CorsContext,
  requestId: string,
  cacheStatus: string,
): Headers {
  const headers = new Headers()

  for (const name of COPYABLE_HEADERS) {
    const value = upstream.get(name)

    if (value) {
      headers.set(name, value)
    }
  }

  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/octet-stream')
  }

  headers.set('Content-Disposition', safeContentDisposition(source.fileName, 'github-download'))
  headers.set('Cache-Control', buildCacheControl(source.cacheProfile))
  headers.set('CDN-Cache-Control', buildCdnCacheControl(source.cacheProfile))
  headers.set('Cloudflare-CDN-Cache-Control', buildCdnCacheControl(source.cacheProfile))
  headers.set('X-GH-Proxy-Cache', cacheStatus)
  headers.set('Cross-Origin-Resource-Policy', 'same-origin')
  applyCors(headers, cors)
  applyCommonSecurity(headers)
  withRequestId(headers, requestId)

  return headers
}

function cachedResponse(
  cached: Response,
  request: Request,
  source: ResolvedSource,
  cors: CorsContext,
  requestId: string,
): Response {
  const etag = cached.headers.get('ETag')
  const ifNoneMatch = request.headers.get('If-None-Match')
  const lastModified = cached.headers.get('Last-Modified')
  const ifModifiedSince = request.headers.get('If-Modified-Since')
  const notModified = Boolean(
    (etag && ifNoneMatch && etagMatches(ifNoneMatch, etag)) ||
      (lastModified && ifModifiedSince === lastModified),
  )
  const headers = copyUpstreamHeaders(source, cached.headers, cors, requestId, 'HIT')

  if (notModified) {
    headers.delete('Content-Length')
    headers.delete('Content-Range')
    headers.delete('Content-Encoding')
    return new Response(null, { status: 304, headers })
  }

  return new Response(request.method === 'HEAD' ? null : cached.body, {
    status: 200,
    headers,
  })
}

function upstreamFailure(response: Response): never {
  const status = response.status
  void response.body?.cancel()

  if (status === 401 || status === 403 || status === 404) {
    throw new DownloadError(404, 'upstream_not_found', 'GitHub 文件不存在，或当前不可公开访问。')
  }

  if (status === 429) {
    throw new DownloadError(503, 'upstream_rate_limited', 'GitHub 上游暂时限流，请稍后重试。', {
      'Retry-After': '60',
    })
  }

  throw new DownloadError(502, 'upstream_error', 'GitHub 上游返回异常状态。')
}

async function directFetch(
  request: Request,
  source: ResolvedSource,
  env: Env,
  upstreamUrl: string | URL,
  range: string | null,
  conditional: boolean,
): Promise<RedirectedResponse> {
  const headers = makeUpstreamHeaders({
    identityEncoding: true,
    range,
    ifRange: range ? safeIfRange(request.headers.get('If-Range')) : null,
    ifNoneMatch: conditional ? request.headers.get('If-None-Match') : null,
    ifModifiedSince: conditional ? request.headers.get('If-Modified-Since') : null,
    accept: source.kind === 'api' ? 'application/vnd.github+json' : 'application/octet-stream',
  })

  return fetchWithRedirects(upstreamUrl, {
    method: request.method,
    headers,
  })
}

function enforceDirectSize(response: Response, env: Env): number | null {
  const size = parseContentLength(response.headers)

  if (size !== null && size > getRuntimeConfig(env).maxDownloadBytes) {
    void response.body?.cancel()
    throw new DownloadError(413, 'download_too_large', '文件超过当前代理的下载大小上限。')
  }

  return size
}

function probeNotModified(request: Request, probe: UpstreamProbe): boolean {
  const ifNoneMatch = request.headers.get('If-None-Match')

  if (ifNoneMatch && probe.etag && etagMatches(ifNoneMatch, probe.etag)) {
    return true
  }

  const ifModifiedSince = request.headers.get('If-Modified-Since')
  return Boolean(ifModifiedSince && probe.lastModified && ifModifiedSince === probe.lastModified)
}

function notModifiedResponse(
  probe: UpstreamProbe,
  source: ResolvedSource,
  cors: CorsContext,
  requestId: string,
): Response {
  const headers = copyUpstreamHeaders(source, probe.response.headers, cors, requestId, 'BYPASS')
  headers.delete('Content-Length')
  headers.delete('Content-Range')
  headers.delete('Content-Encoding')
  return new Response(null, { status: 304, headers })
}

function limitedStream(body: ReadableStream<Uint8Array>, maxBytes: number): ReadableStream<Uint8Array> {
  const reader = body.getReader()
  let received = 0

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read()

      if (done) {
        controller.close()
        return
      }

      received += value.byteLength

      if (received > maxBytes) {
        await reader.cancel('Download exceeds configured limit')
        controller.error(new Error('Download exceeds configured limit'))
        return
      }

      controller.enqueue(value)
    },
    async cancel(reason) {
      await reader.cancel(reason)
    },
  })
}

function handleDirectResponse(
  upstream: RedirectedResponse,
  request: Request,
  source: ResolvedSource,
  env: Env,
  ctx: ExecutionContext,
  cacheKey: Request,
  cors: CorsContext,
  requestId: string,
  range: string | null,
): Response {
  const { response } = upstream

  if (response.status === 304) {
    const headers = copyUpstreamHeaders(source, response.headers, cors, requestId, 'MISS')
    headers.delete('Content-Length')
    return new Response(null, { status: 304, headers })
  }

  if (!response.ok && response.status !== 416) {
    upstreamFailure(response)
  }

  const size = enforceDirectSize(response, env)
  const headers = copyUpstreamHeaders(source, response.headers, cors, requestId, 'MISS')
  let body = response.body

  if (range || response.status === 206) {
    // Never let a partial representation poison a whole-file cache entry.
    headers.set('Cache-Control', 'no-store')
    headers.set('CDN-Cache-Control', 'no-store')
    headers.set('Cloudflare-CDN-Cache-Control', 'no-store')
  }

  if (body && request.method === 'GET' && size === null) {
    headers.delete('Content-Length')
    body = limitedStream(body, getRuntimeConfig(env).maxDownloadBytes)
  }

  const proxied = new Response(request.method === 'HEAD' ? null : body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })

  if (request.method === 'GET' && !range && response.status === 200) {
    putCache(ctx, cacheKey, proxied, requestId)
  }

  return proxied
}

async function readExactBytes(
  response: Response,
  expected: number,
  hasVerifiedContentLength: boolean,
): Promise<Uint8Array> {
  if (!response.body) {
    throw new DownloadError(502, 'range_body_missing', '上游分片响应没有正文。')
  }

  // GitHub Range responses normally carry an exact Content-Length. In that
  // case use the runtime's native buffer collection instead of copying every
  // stream chunk again in JavaScript.
  if (hasVerifiedContentLength) {
    const buffer = await response.arrayBuffer()

    if (buffer.byteLength !== expected) {
      throw new DownloadError(502, 'range_short', '上游分片长度不足。')
    }

    return new Uint8Array(buffer)
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let received = 0

  try {
    while (true) {
      const { done, value } = await reader.read()

      if (done) {
        break
      }

      received += value.byteLength

      if (received > expected) {
        throw new DownloadError(502, 'range_overrun', '上游分片长度超过预期。')
      }

      chunks.push(value)
    }
  } catch (error) {
    await reader.cancel(error).catch(() => undefined)
    throw error
  }

  if (received !== expected) {
    throw new DownloadError(502, 'range_short', '上游分片长度不足。')
  }

  const output = new Uint8Array(received)
  let offset = 0

  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }

  return output
}

async function fetchRangePart(
  finalUrl: URL,
  start: number,
  end: number,
  total: number,
  probe: UpstreamProbe,
  request: Request,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const expected = end - start + 1
  let lastError: unknown

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const headers = makeUpstreamHeaders({
        identityEncoding: true,
        range: `bytes=${start}-${end}`,
        ifRange:
          probe.etag && !probe.etag.startsWith('W/')
            ? probe.etag
            : safeIfRange(probe.lastModified ?? request.headers.get('If-Range')),
        accept: 'application/octet-stream',
      })
      const result = await fetchWithRedirects(finalUrl, {
        method: 'GET',
        headers,
        signal,
      })

      if (result.response.status === 200) {
        await result.response.body?.cancel()
        throw new DownloadError(502, 'range_not_supported', 'GitHub 上游未对该文件启用 Range。')
      }

      if (!result.response.ok) {
        const status = result.response.status
        await result.response.body?.cancel()

        if (status >= 500 && attempt === 0) {
          lastError = new DownloadError(502, 'range_retryable', '上游分片请求失败。')
          continue
        }

        throw new DownloadError(502, 'range_failed', '上游分片请求失败。')
      }

      if (result.response.status !== 206) {
        await result.response.body?.cancel()
        throw new DownloadError(502, 'range_status_invalid', '上游分片响应状态不正确。')
      }

      const contentRange = result.response.headers.get('Content-Range')
      const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(contentRange ?? '')

      if (!match || Number(match[1]) !== start || Number(match[2]) !== end || Number(match[3]) !== total) {
        await result.response.body?.cancel()
        throw new DownloadError(502, 'range_header_invalid', '上游分片范围不匹配。')
      }

      const contentLength = parseContentLength(result.response.headers)

      if (contentLength !== null && contentLength !== expected) {
        await result.response.body?.cancel()
        throw new DownloadError(502, 'range_length_invalid', '上游分片长度不匹配。')
      }

      return await readExactBytes(result.response, expected, contentLength === expected)
    } catch (error) {
      if (signal.aborted) {
        throw error
      }

      if (error instanceof DownloadError && error.code === 'range_not_supported') {
        throw error
      }

      lastError = error

      if (attempt === 1) {
        break
      }
    }
  }

  if (lastError instanceof Error) {
    throw lastError
  }

  throw new DownloadError(502, 'range_failed', '上游分片请求失败。')
}

function streamFromAsyncIterator(iterator: AsyncGenerator<Uint8Array>): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await iterator.next()

        if (next.done) {
          controller.close()
          return
        }

        controller.enqueue(next.value)
      } catch (error) {
        controller.error(error)
      }
    },
    async cancel() {
      await iterator.return(undefined)
    },
  })
}

async function buildSegmentedResponse(
  probe: UpstreamProbe,
  request: Request,
  source: ResolvedSource,
  env: Env,
  ctx: ExecutionContext,
  cacheKey: Request,
  cors: CorsContext,
  requestId: string,
): Promise<Response> {
  const config = getRuntimeConfig(env)
  const partCount = Math.ceil(probe.size / config.rangePartBytes)
  const abortController = new AbortController()
  const pending = new Map<number, Promise<PartResult>>()
  let nextPart = 1

  const launch = (index: number): void => {
    const start = index * config.rangePartBytes
    const end = Math.min(probe.size - 1, start + config.rangePartBytes - 1)
    const promise = fetchRangePart(probe.finalUrl, start, end, probe.size, probe, request, abortController.signal)
      .then((data): PartResult => ({ ok: true, data }))
      .catch((error: unknown): PartResult => ({ ok: false, error }))

    pending.set(index, promise)
  }

  const fillWindow = (): void => {
    while (pending.size < config.rangeConcurrency && nextPart < partCount) {
      launch(nextPart)
      nextPart += 1
    }
  }

  const first = await fetchRangePart(
    probe.finalUrl,
    0,
    Math.min(probe.size - 1, config.rangePartBytes - 1),
    probe.size,
    probe,
    request,
    abortController.signal,
  ).catch(async (error: unknown) => {
    abortController.abort()
    await Promise.allSettled([...pending.values()])
    throw error
  })

  fillWindow()

  async function* iterator(): AsyncGenerator<Uint8Array> {
    try {
      yield first

      for (let index = 1; index < partCount; index += 1) {
        fillWindow()
        const result = await pending.get(index)!
        pending.delete(index)

        if (!result.ok) {
          throw result.error instanceof Error
            ? result.error
            : new DownloadError(502, 'range_failed', '上游分片请求失败。')
        }

        if (result.data) {
          yield result.data
        }
      }
    } finally {
      abortController.abort()
      await Promise.allSettled([...pending.values()])
    }
  }

  const headers = copyUpstreamHeaders(source, probe.response.headers, cors, requestId, 'MISS')
  headers.delete('Content-Range')
  headers.set('Content-Length', String(probe.size))
  headers.set('Accept-Ranges', 'bytes')
  headers.set('X-GH-Proxy-Engine', `range-queue-${Math.min(config.rangeConcurrency, partCount)}`)

  const response = new Response(streamFromAsyncIterator(iterator()), {
    status: 200,
    headers,
  })

  putCache(ctx, cacheKey, response, requestId)
  return response
}

function isDocumentNavigation(request: Request): boolean {
  if (request.method !== 'GET' || request.headers.has('Range')) {
    return false
  }

  const destination = request.headers.get('Sec-Fetch-Dest')?.trim().toLowerCase()

  if (destination) {
    return destination === 'document'
  }

  const mode = request.headers.get('Sec-Fetch-Mode')?.trim().toLowerCase()

  if (mode) {
    return mode === 'navigate'
  }

  return request.headers.get('Accept')?.toLowerCase().includes('text/html') ?? false
}

async function captchaRequiredResponse(request: Request, env: Env, requestId: string): Promise<Response> {
  if (isDocumentNavigation(request)) {
    try {
      const pageUrl = new URL('/', request.url)
      const page = await env.ASSETS.fetch(
        new Request(pageUrl.href, {
          method: 'GET',
          headers: { Accept: 'text/html' },
        }),
      )

      if (page.ok && page.body) {
        const headers = new Headers(page.headers)

        for (const name of [
          'Content-Encoding',
          'Content-Length',
          'Content-Disposition',
          'Content-Range',
          'Accept-Ranges',
          'ETag',
          'Last-Modified',
          'Set-Cookie',
          'CF-Cache-Status',
          'Vary',
        ]) {
          headers.delete(name)
        }

        headers.set('Content-Type', 'text/html; charset=utf-8')
        headers.set('Cache-Control', 'no-store')
        headers.set('CDN-Cache-Control', 'no-store')
        headers.set('Cloudflare-CDN-Cache-Control', 'no-store')
        headers.set('X-GH-Proxy-Cache', 'BYPASS')
        headers.set('X-Captcha-Required', '1')
        applyPageSecurity(headers)
        withRequestId(headers, requestId)

        return new Response(page.body, { status: 200, headers })
      }

      await page.body?.cancel()
    } catch (error) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          requestId,
          code: 'verification_page_failed',
          error: error instanceof Error ? error.name : 'UnknownError',
        }),
      )
    }
  }

  throw new DownloadError(
    403,
    'captcha_required',
    '下载此文件前需要完成 Cloudflare 验证。',
    { 'X-Captcha-Required': '1' },
  )
}

function redirectResponse(location: string, requestId: string): Response {
  const headers = new Headers({
    Location: location,
    'Cache-Control': 'no-store',
    'CDN-Cache-Control': 'no-store',
    'Cloudflare-CDN-Cache-Control': 'no-store',
    'X-GH-Proxy-Cache': 'BYPASS',
  })

  applyCommonSecurity(headers)
  withRequestId(headers, requestId)
  return new Response(null, { status: 302, headers })
}

export async function handleDownload(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  requestId: string,
  cors: CorsContext,
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return corsPreflightResponse(cors)
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return methodNotAllowed(requestId, cors)
  }

  try {
    const requestUrl = new URL(request.url)
    let source: ResolvedSource
    let captchaVerified: boolean

    if (requestUrl.pathname.startsWith(SIGNED_DOWNLOAD_PREFIX)) {
      const signed = await verifySignedDownloadPath(request, env, requestUrl.pathname)

      if (!signed) {
        const route = parseSignedDownloadPath(requestUrl.pathname)

        if (route && isDocumentNavigation(request)) {
          return redirectResponse(route.proxyPath, requestId)
        }

        throw new DownloadError(
          403,
          'captcha_required',
          '下载验证已失效，请重新完成 Cloudflare 验证。',
          { 'X-Captcha-Required': '1' },
        )
      }

      source = signed.source
      captchaVerified = true
    } else {
      const input = requestSourceUrl(request)
      source = normalizeGitHubInput(input)

      if (!source.proxyable) {
        throw new DownloadError(400, 'not_a_download', '此链接不是可直接下载的文件，请使用 Release 解析。')
      }

      const passExpiry = source.kind === 'api' ? null : await getDownloadPassExpiry(request, env)

      if (source.kind !== 'api' && passExpiry !== null && isDocumentNavigation(request)) {
        const signedPath = await createSignedDownloadPath(
          request,
          env,
          buildProxyPath(source.inputUrl),
          passExpiry,
        )

        if (signedPath) {
          return redirectResponse(signedPath, requestId)
        }
      }

      captchaVerified = source.kind === 'api' || passExpiry !== null
    }

    const range = request.method === 'GET' ? parseRangeHeader(request.headers.get('Range')) : null
    const cacheKey = await sourceCacheKey(request, source)
    const config = getRuntimeConfig(env)

    if (!range) {
      const cached = await matchCache(cacheKey)

      if (cached) {
        const cachedSize = parseContentLength(cached.headers)

        if (
          !captchaVerified &&
          source.kind !== 'api' &&
          (cachedSize === null || cachedSize > config.captchaThresholdBytes)
        ) {
          void cached.body?.cancel()
          return await captchaRequiredResponse(request, env, requestId)
        }

        return cachedResponse(cached, request, source, cors, requestId)
      }
    }

    const needsProbe =
      source.kind !== 'api' && (!captchaVerified || config.rangeDownloadMode === 'range')
    const probe = needsProbe ? await probeUpstream(source) : null

    if (
      source.kind !== 'api' &&
      !captchaVerified &&
      (!probe || probe.size > config.captchaThresholdBytes)
    ) {
      return await captchaRequiredResponse(request, env, requestId)
    }

    if (probe) {
      if (probe.size > config.maxDownloadBytes) {
        throw new DownloadError(413, 'download_too_large', '文件超过当前代理的下载大小上限。')
      }

      if (probeNotModified(request, probe)) {
        return notModifiedResponse(probe, source, cors, requestId)
      }

      if (request.method === 'HEAD') {
        const headers = copyUpstreamHeaders(source, probe.response.headers, cors, requestId, 'BYPASS')
        return new Response(null, { status: 200, headers })
      }

      if (
        !range &&
        config.rangeDownloadMode === 'range' &&
        probe.size >= config.multiThreadMinBytes &&
        probe.size <= config.multiThreadMaxBytes
      ) {
        try {
          return await buildSegmentedResponse(
            probe,
            request,
            source,
            env,
            ctx,
            cacheKey,
            cors,
            requestId,
          )
        } catch (error) {
          if (error instanceof DownloadError && error.status === 413) {
            throw error
          }
          console.warn(
            JSON.stringify({
              level: 'warn',
              requestId,
              code: 'range_fallback',
              error: error instanceof Error ? error.name : 'UnknownError',
            }),
          )
        }
      }

      const direct = await directFetch(request, source, env, probe.finalUrl, range, true)
      return handleDirectResponse(
        direct,
        request,
        source,
        env,
        ctx,
        cacheKey,
        cors,
        requestId,
        range,
      )
    }

    const direct = await directFetch(request, source, env, source.fetchUrl, range, true)
    return handleDirectResponse(
      direct,
      request,
      source,
      env,
      ctx,
      cacheKey,
      cors,
      requestId,
      range,
    )
  } catch (error) {
    if (error instanceof GitHubSourceError) {
      return apiError(error.status, error.code, error.message, requestId, cors)
    }

    if (error instanceof DownloadError) {
      return apiError(error.status, error.code, error.message, requestId, cors, error.headers)
    }

    if (error instanceof UpstreamError) {
      logFailure(requestId, error.code, error)
      return apiError(502, 'upstream_rejected', 'GitHub 上游连接被安全策略拒绝。', requestId, cors)
    }

    logFailure(requestId, 'download_failed', error)
    return apiError(502, 'download_failed', '下载代理暂时不可用，请稍后重试。', requestId, cors)
  }
}

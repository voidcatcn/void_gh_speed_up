import {
  buildCacheControl,
  buildCdnCacheControl,
  buildProxyPath,
  CACHE_POLICY,
  GitHubSourceError,
  normalizeGitHubInput,
  parseHttpsPrefixedPath,
  parseMirrorPath,
} from '../shared/github-source'
import type { ResolveResponse } from '../shared/types'
import { handleDownloadAccess, SIGNED_DOWNLOAD_PREFIX } from './access'
import { handleDownload } from './download'
import { getRuntimeConfig, type Env, type RateLimiterBinding } from './env'
import {
  apiError,
  type CorsContext,
  corsPreflightResponse,
  jsonResponse,
  logFailure,
  methodNotAllowed,
  resolveCors,
} from './http'
import { handleRelease } from './release'

async function enforceRateLimit(
  request: Request,
  binding: RateLimiterBinding | undefined,
  bucket: 'download' | 'release',
  requestId: string,
  cors: CorsContext,
): Promise<Response | null> {
  if (!binding) {
    return null
  }

  const ip = request.headers.get('CF-Connecting-IP') ?? 'local'

  try {
    const result = await binding.limit({ key: `${bucket}:${ip}` })

    if (result.success) {
      return null
    }

    return apiError(
      429,
      'rate_limited',
      '请求过于频繁，请稍后重试。',
      requestId,
      cors,
      { 'Retry-After': '60' },
    )
  } catch (error) {
    logFailure(requestId, 'rate_limiter_failed', error)
    return apiError(503, 'rate_limiter_unavailable', '安全限流服务暂时不可用。', requestId, cors)
  }
}

function resolveInput(request: Request): string {
  const url = new URL(request.url)
  const input = url.searchParams.get('url')

  if (!input) {
    throw new GitHubSourceError('url_required', '请在 url 参数中提供 GitHub 链接。')
  }

  return input
}

function handleResolve(request: Request, env: Env, requestId: string): Response {
  const source = normalizeGitHubInput(resolveInput(request))
  const body: ResolveResponse = {
    ok: true,
    source: {
      kind: source.kind,
      owner: source.owner,
      repo: source.repo,
      ref: source.ref,
      fileName: source.fileName,
      proxyable: source.proxyable,
      proxyPath: source.proxyable ? buildProxyPath(source.inputUrl) : null,
      cacheProfile: source.cacheProfile,
      browserMaxAge: CACHE_POLICY[source.cacheProfile].browserMaxAge,
      edgeMaxAge: CACHE_POLICY[source.cacheProfile].edgeMaxAge,
      convertedFromBlob: source.convertedFromBlob,
    },
  }

  return jsonResponse(body, {
    requestId,
    cors: resolveCors(request, env),
    cacheControl: buildCacheControl('api'),
    extraHeaders: {
      'CDN-Cache-Control': buildCdnCacheControl('api'),
      'Cloudflare-CDN-Cache-Control': buildCdnCacheControl('api'),
    },
  })
}

function healthResponse(request: Request, env: Env, requestId: string): Response {
  const config = getRuntimeConfig(env)
  return jsonResponse(
    {
      ok: true,
      service: 'void-gh-speed-up',
      version: '1.2.1',
      security: {
        allowedHosts: ['github.com', 'gist.githubusercontent.com', 'api.github.com'],
        methods: ['GET', 'HEAD'],
        maxDownloadBytes: config.maxDownloadBytes,
      },
      acceleration: {
        rangeMode: config.rangeDownloadMode,
        concurrentRangeWorkers: config.rangeConcurrency,
        multiThreadBytes: [config.multiThreadMinBytes, config.multiThreadMaxBytes],
        partBytes: config.rangePartBytes,
      },
      captcha: {
        thresholdBytes: config.captchaThresholdBytes,
        configured: Boolean(env.TURNSTILE_SECRET_KEY),
      },
      rateLimiting: Boolean(env.DOWNLOAD_RATE_LIMITER || env.API_RATE_LIMITER),
    },
    {
      requestId,
      cors: resolveCors(request, env),
      cacheControl: 'no-store',
    },
  )
}

function isKnownApiPath(pathname: string): boolean {
  return (
    pathname === '/api/health' ||
    pathname === '/api/resolve' ||
    pathname === '/api/release' ||
    pathname === '/api/download-access'
  )
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    const requestId = crypto.randomUUID()
    const cors = resolveCors(request, env)
    const isDownloadPath =
      url.pathname === '/gh' ||
      url.pathname.startsWith('/gh/') ||
      url.pathname.startsWith(SIGNED_DOWNLOAD_PREFIX) ||
      parseMirrorPath(url.pathname) !== null ||
      parseHttpsPrefixedPath(url.pathname) !== null
    const isApiPath = url.pathname.startsWith('/api/')

    if (!cors.allowed) {
      return apiError(403, 'origin_not_allowed', '当前来源不在 CORS 白名单中。', requestId, cors)
    }

    if (request.method === 'OPTIONS' && (isDownloadPath || isKnownApiPath(url.pathname))) {
      return corsPreflightResponse(cors, url.pathname === '/api/download-access')
    }

    if (isDownloadPath) {
      const limited = await enforceRateLimit(request, env.DOWNLOAD_RATE_LIMITER, 'download', requestId, cors)

      if (limited) {
        return limited
      }

      return handleDownload(request, env, ctx, requestId, cors)
    }

    if (url.pathname === '/api/health') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return methodNotAllowed(requestId, cors)
      }

      const health = healthResponse(request, env, requestId)
      return request.method === 'HEAD'
        ? new Response(null, { status: health.status, headers: health.headers })
        : health
    }

    if (url.pathname === '/api/resolve') {
      if (request.method !== 'GET') {
        return methodNotAllowed(requestId, cors, 'GET, OPTIONS')
      }

      try {
        return handleResolve(request, env, requestId)
      } catch (error) {
        if (error instanceof GitHubSourceError) {
          return apiError(error.status, error.code, error.message, requestId, cors)
        }

        logFailure(requestId, 'resolve_failed', error)
        return apiError(500, 'resolve_failed', '链接解析暂时不可用。', requestId, cors)
      }
    }

    if (url.pathname === '/api/release') {
      const limited = await enforceRateLimit(request, env.API_RATE_LIMITER, 'release', requestId, cors)

      if (limited) {
        return limited
      }

      return handleRelease(request, env, ctx, requestId, cors)
    }

    if (url.pathname === '/api/download-access') {
      const limited = await enforceRateLimit(request, env.API_RATE_LIMITER, 'release', requestId, cors)

      if (limited) {
        return limited
      }

      return handleDownloadAccess(request, env, requestId, cors)
    }

    if (isApiPath) {
      return apiError(404, 'api_not_found', 'API 路径不存在。', requestId, cors)
    }

    try {
      return await env.ASSETS.fetch(request)
    } catch (error) {
      logFailure(requestId, 'asset_fetch_failed', error)
      return apiError(500, 'asset_unavailable', '静态资源暂时不可用。', requestId, cors)
    }
  },
} satisfies ExportedHandler<Env>

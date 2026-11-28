import {
  buildCacheControl,
  buildCdnCacheControl,
  buildProxyPath,
  GitHubSourceError,
  normalizeGitHubInput,
  parseReleaseTarget,
} from '../shared/github-source'
import type { ReleaseAsset, ReleaseInfo, ReleaseResponse } from '../shared/types'
import { matchCache, putCache, releaseCacheKey } from './cache'
import { getRuntimeConfig, type Env } from './env'
import {
  apiError,
  applyCommonSecurity,
  applyCors,
  type CorsContext,
  jsonResponse,
  logFailure,
  methodNotAllowed,
  withRequestId,
} from './http'
import { fetchWithRedirects, makeUpstreamHeaders, UpstreamError } from './upstream'

const MAX_API_BODY_BYTES = 2 * 1024 * 1024
const MAX_RELEASE_ASSETS = 100

class ReleaseError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ReleaseError'
    this.status = status
    this.code = code
  }
}

interface GithubRelease {
  tag_name?: unknown
  name?: unknown
  published_at?: unknown
  html_url?: unknown
  prerelease?: unknown
  assets?: unknown
}

interface GithubAsset {
  name?: unknown
  size?: unknown
  download_count?: unknown
  content_type?: unknown
  browser_download_url?: unknown
}

interface GithubRepository {
  private?: unknown
}

function releaseInput(request: Request): string {
  const url = new URL(request.url)
  const input = url.searchParams.get('url')
  const extraKeys = [...url.searchParams.keys()].filter((key) => key !== 'url')

  if (!input || extraKeys.length > 0) {
    throw new ReleaseError(400, 'release_target_required', '请在 url 参数中提供 GitHub 仓库或 Release 链接。')
  }

  return input
}

async function readJson<T>(response: Response): Promise<T> {
  const contentLength = response.headers.get('Content-Length')

  if (contentLength && Number.parseInt(contentLength, 10) > MAX_API_BODY_BYTES) {
    await response.body?.cancel()
    throw new ReleaseError(502, 'api_response_too_large', 'GitHub API 响应超过安全上限。')
  }

  const text = await response.text()

  if (new TextEncoder().encode(text).byteLength > MAX_API_BODY_BYTES) {
    throw new ReleaseError(502, 'api_response_too_large', 'GitHub API 响应超过安全上限。')
  }

  try {
    return JSON.parse(text) as T
  } catch {
    throw new ReleaseError(502, 'api_json_invalid', 'GitHub API 返回了无效数据。')
  }
}

function mapApiFailure(response: Response, requestId: string): never {
  const status = response.status
  const remaining = response.headers.get('X-RateLimit-Remaining')
  void response.body?.cancel()

  if (status === 404) {
    throw new ReleaseError(404, 'release_not_found', '没有找到公开 Release 或仓库不存在。')
  }

  if (status === 403 && remaining === '0') {
    throw new ReleaseError(503, 'github_rate_limited', 'GitHub API 已限流，请稍后重试或配置只读令牌。')
  }

  logFailure(requestId, 'github_api_failure', new Error(`GitHub API status ${status}`))
  throw new ReleaseError(502, 'github_api_unavailable', 'GitHub API 暂时不可用，请稍后重试。')
}

async function githubApiGet(path: string, env: Env, requestId: string): Promise<Response> {
  const config = getRuntimeConfig(env)
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), config.apiTimeoutMs)

  try {
    const headers = makeUpstreamHeaders({
      accept: 'application/vnd.github+json',
      githubToken: env.GITHUB_TOKEN,
    })
    headers.set('X-GitHub-Api-Version', '2022-11-28')

    const result = await fetchWithRedirects(`https://api.github.com${path}`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    })

    return result.response
  } catch (error) {
    if (error instanceof UpstreamError) {
      throw error
    }

    if (controller.signal.aborted) {
      throw new ReleaseError(504, 'github_api_timeout', 'GitHub API 请求超时。')
    }

    throw new ReleaseError(502, 'github_api_failed', '无法连接 GitHub API。')
  } finally {
    clearTimeout(timeout)
  }
}

async function assertPublicRepository(owner: string, repo: string, env: Env, requestId: string): Promise<void> {
  if (!env.GITHUB_TOKEN) {
    return
  }

  const response = await githubApiGet(`/repos/${owner}/${repo}`, env, requestId)

  if (!response.ok) {
    mapApiFailure(response, requestId)
  }

  const metadata = await readJson<GithubRepository>(response)

  if (metadata.private !== false) {
    throw new ReleaseError(404, 'release_not_found', '没有找到公开 Release 或仓库不存在。')
  }
}

async function fetchRelease(
  owner: string,
  repo: string,
  tag: string | undefined,
  env: Env,
  requestId: string,
): Promise<GithubRelease> {
  await assertPublicRepository(owner, repo, env, requestId)
  const releasePath = tag
    ? `/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(tag)}`
    : `/repos/${owner}/${repo}/releases/latest`
  const response = await githubApiGet(releasePath, env, requestId)

  if (response.ok) {
    return readJson<GithubRelease>(response)
  }

  if (!tag && response.status === 404) {
    void response.body?.cancel()
    const listResponse = await githubApiGet(`/repos/${owner}/${repo}/releases?per_page=1`, env, requestId)

    if (!listResponse.ok) {
      mapApiFailure(listResponse, requestId)
    }

    const releases = await readJson<unknown>(listResponse)

    if (!Array.isArray(releases) || releases.length === 0) {
      throw new ReleaseError(404, 'release_not_found', '这个仓库还没有公开 Release。')
    }

    return releases[0] as GithubRelease
  }

  mapApiFailure(response, requestId)
}

function safeTagPath(tag: string): string {
  return tag.split('/').map((segment) => encodeURIComponent(segment)).join('/')
}

function safeGithubReleaseUrl(value: unknown, owner: string, repo: string, tag: string): string {
  if (typeof value === 'string') {
    try {
      const url = new URL(value)

      if (
        url.protocol === 'https:' &&
        url.hostname === 'github.com' &&
        url.pathname.startsWith(`/${owner}/${repo}/releases`)
      ) {
        return url.href
      }
    } catch {
      // Fall through to a constructed, trusted URL.
    }
  }

  return `https://github.com/${owner}/${repo}/releases/tag/${safeTagPath(tag)}`
}

function toReleaseAssets(rawAssets: unknown, owner: string, repo: string): { assets: ReleaseAsset[]; truncated: boolean } {
  if (!Array.isArray(rawAssets)) {
    return { assets: [], truncated: false }
  }

  const assets: ReleaseAsset[] = []

  for (const raw of rawAssets.slice(0, MAX_RELEASE_ASSETS)) {
    if (!raw || typeof raw !== 'object') {
      continue
    }

    const candidate = raw as GithubAsset
    const assetName =
      typeof candidate.name === 'string'
        ? candidate.name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 255)
        : ''

    if (
      assetName.length === 0 ||
      typeof candidate.size !== 'number' ||
      !Number.isSafeInteger(candidate.size) ||
      candidate.size < 0 ||
      typeof candidate.browser_download_url !== 'string'
    ) {
      continue
    }

    try {
      const source = normalizeGitHubInput(candidate.browser_download_url)

      if (
        !source.proxyable ||
        source.kind !== 'release-asset' ||
        source.owner !== owner ||
        source.repo !== repo
      ) {
        continue
      }

      assets.push({
        name: assetName,
        size: candidate.size,
        downloadCount:
          typeof candidate.download_count === 'number' && Number.isSafeInteger(candidate.download_count)
            ? candidate.download_count
            : 0,
        contentType: typeof candidate.content_type === 'string' ? candidate.content_type.slice(0, 100) : null,
        proxyPath: buildProxyPath(source.inputUrl),
      })
    } catch {
      continue
    }
  }

  return { assets, truncated: rawAssets.length > MAX_RELEASE_ASSETS }
}

function normalizeRelease(raw: GithubRelease, owner: string, repo: string): ReleaseInfo {
  if (
    typeof raw.tag_name !== 'string' ||
    !raw.tag_name ||
    raw.tag_name.length > 255 ||
    raw.tag_name.includes('..') ||
    /[\u0000-\u001f\u007f]/.test(raw.tag_name)
  ) {
    throw new ReleaseError(502, 'release_payload_invalid', 'GitHub Release 数据缺少有效 tag。')
  }

  const tag = raw.tag_name
  const tagPath = safeTagPath(tag)
  const { assets, truncated } = toReleaseAssets(raw.assets, owner, repo)
  const zipInput = `https://github.com/${owner}/${repo}/archive/refs/tags/${tagPath}.zip`
  const tarInput = `https://github.com/${owner}/${repo}/archive/refs/tags/${tagPath}.tar.gz`
  const zipSource = normalizeGitHubInput(zipInput)
  const tarSource = normalizeGitHubInput(tarInput)
  const publishedAt =
    typeof raw.published_at === 'string' && !Number.isNaN(Date.parse(raw.published_at))
      ? new Date(raw.published_at).toISOString()
      : null

  return {
    owner,
    repo,
    tag,
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200)
        : tag,
    publishedAt,
    prerelease: raw.prerelease === true,
    htmlUrl: safeGithubReleaseUrl(raw.html_url, owner, repo, tag),
    sourceArchivePaths: {
      zip: buildProxyPath(zipSource.inputUrl),
      tarGz: buildProxyPath(tarSource.inputUrl),
    },
    assets,
    truncated,
  }
}

function cachedReleaseResponse(cached: Response, cors: CorsContext, requestId: string): Response {
  const headers = new Headers(cached.headers)
  headers.set('X-GH-Proxy-Cache', 'HIT')
  headers.set('Cross-Origin-Resource-Policy', 'same-origin')
  applyCors(headers, cors)
  applyCommonSecurity(headers)
  withRequestId(headers, requestId)
  return new Response(cached.body, { status: 200, headers })
}

export async function handleRelease(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  requestId: string,
  cors: CorsContext,
): Promise<Response> {
  if (request.method !== 'GET') {
    return methodNotAllowed(requestId, cors, 'GET, OPTIONS')
  }

  try {
    const target = parseReleaseTarget(releaseInput(request))
    const cacheKey = await releaseCacheKey(request, target.owner, target.repo, target.tag)
    const cached = await matchCache(cacheKey)

    if (cached) {
      return cachedReleaseResponse(cached, cors, requestId)
    }

    const raw = await fetchRelease(target.owner, target.repo, target.tag, env, requestId)
    const release = normalizeRelease(raw, target.owner, target.repo)
    const body: ReleaseResponse = { ok: true, release }
    const response = jsonResponse(body, {
      requestId,
      cors,
      cacheControl: buildCacheControl('api'),
      extraHeaders: {
        'CDN-Cache-Control': buildCdnCacheControl('api'),
        'Cloudflare-CDN-Cache-Control': buildCdnCacheControl('api'),
        'X-GH-Proxy-Cache': 'MISS',
      },
    })

    putCache(ctx, cacheKey, response, requestId)
    return response
  } catch (error) {
    if (error instanceof GitHubSourceError) {
      return apiError(error.status, error.code, error.message, requestId, cors)
    }

    if (error instanceof ReleaseError) {
      return apiError(error.status, error.code, error.message, requestId, cors)
    }

    if (error instanceof UpstreamError) {
      logFailure(requestId, error.code, error)
      return apiError(502, 'github_api_rejected', 'GitHub API 连接被安全策略拒绝。', requestId, cors)
    }

    logFailure(requestId, 'release_failed', error)
    return apiError(502, 'release_failed', 'Release 解析暂时不可用，请稍后重试。', requestId, cors)
  }
}

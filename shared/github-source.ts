import type {
  CacheProfile,
  ReleaseTarget,
  ResolvedSource,
} from './types'

const MAX_INPUT_LENGTH = 4096
const MAX_FILE_PATH_LENGTH = 1024
const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/
const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/
const GIST_ID_PATTERN = /^[A-Za-z0-9]{1,64}$/
const FULL_SHA_PATTERN = /^[a-fA-F0-9]{40}$/
const SAFE_REF_PATTERN = /^(?!.*\.\.)(?!.*\/\/)[A-Za-z0-9._~@+\-/]{1,255}$/
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f\\]/
const MIRROR_PATH_HOSTS = new Set([
  'github.com',
  'gist.githubusercontent.com',
  'api.github.com',
])

export const CACHE_POLICY: Record<
  CacheProfile,
  { browserMaxAge: number; edgeMaxAge: number; staleWhileRevalidate: number }
> = {
  immutable: {
    browserMaxAge: 31_536_000,
    edgeMaxAge: 31_536_000,
    staleWhileRevalidate: 86_400,
  },
  release: {
    browserMaxAge: 86_400,
    edgeMaxAge: 604_800,
    staleWhileRevalidate: 604_800,
  },
  mutable: {
    browserMaxAge: 300,
    edgeMaxAge: 900,
    staleWhileRevalidate: 3_600,
  },
  api: {
    browserMaxAge: 30,
    edgeMaxAge: 300,
    staleWhileRevalidate: 300,
  },
}

export class GitHubSourceError extends Error {
  readonly code: string
  readonly status: number

  constructor(code: string, message: string, status = 400) {
    super(message)
    this.name = 'GitHubSourceError'
    this.code = code
    this.status = status
  }
}

function fail(code: string, message: string, status = 400): never {
  throw new GitHubSourceError(code, message, status)
}

function decodeSegment(segment: string, field: string): string {
  let decoded: string

  try {
    decoded = decodeURIComponent(segment)
  } catch {
    fail('invalid_encoding', `${field} 含有无效的 URL 编码。`)
  }

  if (
    !decoded ||
    decoded === '.' ||
    decoded === '..' ||
    decoded.includes('/') ||
    CONTROL_CHARACTER_PATTERN.test(decoded)
  ) {
    fail('invalid_path', `${field} 路径不合法。`)
  }

  return decoded
}

function decodePath(segments: string[], field: string): string[] {
  const decoded = segments.map((segment) => decodeSegment(segment, field))

  if (decoded.join('/').length > MAX_FILE_PATH_LENGTH) {
    fail('path_too_long', `${field} 路径过长。`)
  }

  return decoded
}

function validateOwner(owner: string): string {
  if (!OWNER_PATTERN.test(owner)) {
    fail('invalid_owner', 'GitHub 用户名不合法。')
  }

  return owner
}

function validateRepo(repo: string): string {
  if (!REPO_PATTERN.test(repo) || repo === '.' || repo === '..') {
    fail('invalid_repo', 'GitHub 仓库名不合法。')
  }

  return repo
}

function validateRef(ref: string): string {
  if (!SAFE_REF_PATTERN.test(ref) || ref.endsWith('/') || ref.includes('.git/')) {
    fail('invalid_ref', 'Git ref 不合法。')
  }

  return ref
}

function validateTag(tag: string): string {
  if (
    !tag ||
    tag.length > 255 ||
    tag === '.' ||
    tag === '..' ||
    tag.includes('..') ||
    CONTROL_CHARACTER_PATTERN.test(tag)
  ) {
    fail('invalid_tag', 'Release tag 不合法。')
  }

  return tag
}

function encodePathSegments(segments: string[]): string {
  return segments.map((segment) => encodeURIComponent(segment)).join('/')
}

function assertCleanUrl(url: URL): void {
  if (url.protocol !== 'https:') {
    fail('https_required', '只接受 HTTPS 链接。')
  }

  if (url.username || url.password || url.port) {
    fail('invalid_url_authority', '链接不能包含账号、密码或自定义端口。')
  }

  // Query strings are never forwarded to GitHub. Drop them before deriving
  // path-based allowlist checks and cache keys.
  url.search = ''
  url.hash = ''
}

function profileForRef(ref?: string): CacheProfile {
  return ref && FULL_SHA_PATTERN.test(ref) ? 'immutable' : 'mutable'
}

function fileNameFromPath(pathSegments: string[], fallback: string): string {
  return pathSegments.at(-1) || fallback
}

function buildRawUrl(owner: string, repo: string, ref: string, path: string[]): string {
  const encodedRef = encodeURIComponent(ref)
  const encodedPath = encodePathSegments(path)
  return `https://raw.githubusercontent.com/${owner}/${repo}/${encodedRef}/${encodedPath}`
}

function parseGithubUrl(url: URL): ResolvedSource | null {
  const rawSegments = url.pathname.split('/').slice(1)

  if (rawSegments.at(-1) === '') {
    rawSegments.pop()
  }

  if (rawSegments.some((segment) => segment === '')) {
    fail('invalid_path', 'GitHub 路径不能包含空段。')
  }

  const segments = decodePath(rawSegments.filter(Boolean), 'GitHub')

  if (segments.length === 0) {
    fail('repository_required', '请提供具体仓库或下载链接。')
  }

  if (segments.length < 2) {
    fail('repository_required', '链接中缺少仓库名。')
  }

  const owner = validateOwner(segments[0]!)
  const repo = validateRepo(segments[1]!)
  const action = segments[2]
  const inputUrl = `${url.origin}${url.pathname}`

  if (!action && segments.length === 2) {
    return {
      inputUrl,
      fetchUrl: inputUrl,
      kind: 'repository',
      cacheProfile: 'api',
      proxyable: false,
      owner,
      repo,
      convertedFromBlob: false,
    }
  }

  if (action === 'archive' && segments.length >= 4) {
    const fileName = segments.at(-1)!
    const extension = fileName.endsWith('.tar.gz') ? '.tar.gz' : fileName.endsWith('.zip') ? '.zip' : null

    if (!extension) {
      fail('unsupported_archive', '源码压缩包只支持 .zip 或 .tar.gz。')
    }

    const refSegments = segments.slice(3)
    refSegments[refSegments.length - 1] = fileName.slice(0, -extension.length)
    const ref = validateRef(refSegments.join('/'))

    return {
      inputUrl,
      fetchUrl: inputUrl,
      kind: 'archive',
      cacheProfile: profileForRef(ref),
      proxyable: true,
      owner,
      repo,
      ref,
      fileName: `${repo}-${ref.replaceAll('/', '-')}${extension}`,
      convertedFromBlob: false,
    }
  }

  if (
    action === 'releases' &&
    ((segments[3] === 'download' && segments.length >= 6) ||
      (segments[3] === 'latest' && segments[4] === 'download' && segments.length >= 6))
  ) {
    const tag = segments[3] === 'latest' ? 'latest' : validateTag(segments[4]!)
    const assetSegments = segments.slice(5)
    const fileName = fileNameFromPath(assetSegments, `${repo}-release-asset`)

    return {
      inputUrl,
      fetchUrl: inputUrl,
      kind: 'release-asset',
      cacheProfile: tag === 'latest' ? 'mutable' : 'release',
      proxyable: true,
      owner,
      repo,
      ref: tag,
      fileName,
      convertedFromBlob: false,
    }
  }

  if (action === 'releases' && segments[3] === 'tag' && segments.length >= 5) {
    return {
      inputUrl,
      fetchUrl: inputUrl,
      kind: 'release-page',
      cacheProfile: 'api',
      proxyable: false,
      owner,
      repo,
      ref: validateTag(segments.slice(4).join('/')),
      convertedFromBlob: false,
    }
  }

  if (action === 'blob' && segments.length >= 5) {
    const ref = validateRef(segments[3]!)
    const filePath = segments.slice(4)
    const fetchUrl = buildRawUrl(owner, repo, ref, filePath)

    return {
      inputUrl,
      fetchUrl,
      kind: 'raw-file',
      cacheProfile: profileForRef(ref),
      proxyable: true,
      owner,
      repo,
      ref,
      fileName: fileNameFromPath(filePath, `${repo}-file`),
      convertedFromBlob: true,
    }
  }

  if (action === 'raw' && segments.length >= 5) {
    const ref = validateRef(segments[3]!)
    const filePath = segments.slice(4)
    const fetchUrl = buildRawUrl(owner, repo, ref, filePath)

    return {
      inputUrl,
      fetchUrl,
      kind: 'raw-file',
      cacheProfile: profileForRef(ref),
      proxyable: true,
      owner,
      repo,
      ref,
      fileName: fileNameFromPath(filePath, `${repo}-file`),
      convertedFromBlob: true,
    }
  }

  if (action === 'releases' && (segments.length === 3 || segments[3] === 'latest')) {
    return {
      inputUrl,
      fetchUrl: inputUrl,
      kind: 'release-page',
      cacheProfile: 'api',
      proxyable: false,
      owner,
      repo,
      convertedFromBlob: false,
    }
  }

  fail('unsupported_github_path', '仅支持 archive、release 文件、blob 文件与指定 Release 页面。')
}

function parseGistUrl(url: URL): ResolvedSource {
  const rawSegments = url.pathname.split('/').filter(Boolean)
  const segments = decodePath(rawSegments, 'Gist')

  if (segments.length < 4 || segments[2] !== 'raw') {
    fail('unsupported_gist_path', '仅支持 gist.githubusercontent.com 的 raw 文件。')
  }

  const owner = validateOwner(segments[0]!)
  const gistId = segments[1]!

  if (!GIST_ID_PATTERN.test(gistId)) {
    fail('invalid_gist_id', 'Gist ID 不合法。')
  }

  const filePath = segments.slice(3)

  if (filePath.length === 0 && segments.at(-1) !== 'raw') {
    fail('gist_file_required', 'Gist 链接缺少 raw 文件路径。')
  }

  const revision = filePath[0] && FULL_SHA_PATTERN.test(filePath[0]) ? filePath[0] : undefined
  const inputUrl = `${url.origin}${url.pathname}`

  return {
    inputUrl,
    fetchUrl: inputUrl,
    kind: 'gist',
    cacheProfile: revision ? 'immutable' : 'mutable',
    proxyable: true,
    owner,
    ref: revision,
    fileName: fileNameFromPath(filePath, `${gistId}-gist`),
    convertedFromBlob: false,
  }
}

function parseApiUrl(url: URL): ResolvedSource {
  const segments = decodePath(url.pathname.split('/').filter(Boolean), 'GitHub API')

  if (segments[0] !== 'repos' || segments.length < 3) {
    fail('unsupported_api_path', '仅支持 /repos/{owner}/{repo} 及公开 Release API。')
  }

  const owner = validateOwner(segments[1]!)
  const repo = validateRepo(segments[2]!)
  const remainder = segments.slice(3)
  const isRepository = remainder.length === 0
  const isReleaseList = remainder.length === 1 && remainder[0] === 'releases'
  const isLatestRelease = remainder.length === 2 && remainder[0] === 'releases' && remainder[1] === 'latest'
  const isTaggedRelease = remainder.length >= 3 && remainder[0] === 'releases' && remainder[1] === 'tags'
  const isTagList = remainder.length === 1 && remainder[0] === 'tags'

  if (!isRepository && !isReleaseList && !isLatestRelease && !isTaggedRelease && !isTagList) {
    fail('unsupported_api_path', 'GitHub API 仅允许读取仓库、Release 与 Tag 元数据。')
  }

  if (isTaggedRelease) {
    validateTag(remainder.slice(2).join('/'))
  }

  const inputUrl = `${url.origin}${url.pathname}`

  return {
    inputUrl,
    fetchUrl: inputUrl,
    kind: 'api',
    cacheProfile: 'api',
    proxyable: true,
    owner,
    repo,
    fileName: `${repo}-${remainder.at(-1) ?? 'repository'}.json`,
    convertedFromBlob: false,
  }
}

export function normalizeGitHubInput(input: string): ResolvedSource {
  const trimmed = input.trim()

  if (!trimmed) {
    fail('url_required', '请输入 GitHub 链接。')
  }

  if (trimmed.length > MAX_INPUT_LENGTH) {
    fail('url_too_long', '链接长度超过安全上限。', 414)
  }

  if (/(?:^|\/)(?:\.\.|%2e%2e)(?=\/|$)/i.test(trimmed)) {
    fail('invalid_path', '链接包含不安全的路径片段。')
  }

  let url: URL

  try {
    url = new URL(trimmed)
  } catch {
    fail('invalid_url', '请输入完整的 HTTPS GitHub 链接。')
  }

  assertCleanUrl(url)

  const hostname = url.hostname.toLowerCase()
  url.hostname = hostname
  if (hostname === 'github.com') {
    return parseGithubUrl(url) as ResolvedSource
  }

  if (hostname === 'gist.githubusercontent.com') {
    return parseGistUrl(url)
  }

  if (hostname === 'api.github.com') {
    return parseApiUrl(url)
  }

  fail('host_not_allowed', '只允许 github.com、gist.githubusercontent.com 与 api.github.com。')
}

export function parseReleaseTarget(input: string): ReleaseTarget {
  const trimmed = input.trim()

  if (!trimmed || trimmed.length > MAX_INPUT_LENGTH) {
    fail('release_target_required', '请输入仓库地址或 owner/repo。')
  }

  const shorthandInput = trimmed.split(/[?#]/, 1)[0] ?? ''
  const shorthand = /^([^/\s]+)\/([^/\s]+?)(?:\.git)?$/.exec(shorthandInput)

  if (shorthand) {
    return {
      owner: validateOwner(shorthand[1]!),
      repo: validateRepo(shorthand[2]!),
    }
  }

  let url: URL

  try {
    url = new URL(trimmed)
  } catch {
    fail('invalid_release_target', '请输入 GitHub 仓库、Release 页面或 owner/repo。')
  }

  assertCleanUrl(url)
  const hostname = url.hostname.toLowerCase()
  const segments = decodePath(url.pathname.split('/').filter(Boolean), 'Release')

  if (hostname === 'api.github.com') {
    if (segments[0] === 'repos' && segments.length >= 3) {
      return {
        owner: validateOwner(segments[1]!),
        repo: validateRepo(segments[2]!),
        tag: segments[3] === 'releases' && segments[4] === 'tags' ? validateTag(segments.slice(5).join('/')) : undefined,
      }
    }

    fail('invalid_release_target', 'GitHub API 链接必须指向仓库或 Release。')
  }

  if (hostname !== 'github.com' || segments.length < 2) {
    fail('invalid_release_target', 'Release 解析只接受 GitHub 仓库链接。')
  }

  const owner = validateOwner(segments[0]!)
  const repo = validateRepo(segments[1]!)
  const tag =
    segments[2] === 'releases' && segments[3] === 'tag' && segments.length >= 5
      ? validateTag(segments.slice(4).join('/'))
      : segments[2] === 'releases' && segments[3] === 'download' && segments.length >= 5
        ? validateTag(segments[4]!)
        : undefined

  return { owner, repo, tag }
}

export function buildProxyPath(inputUrl: string): string {
  const url = new URL(inputUrl)
  return `/${url.hostname}${url.pathname}`
}

export function parseMirrorPath(pathname: string): string | null {
  const value = pathname.startsWith('/') ? pathname.slice(1) : pathname
  const separator = value.indexOf('/')

  if (separator <= 0) {
    return null
  }

  const host = value.slice(0, separator).toLowerCase()

  if (!MIRROR_PATH_HOSTS.has(host)) {
    return null
  }

  return `https://${value}`
}

export function parseHttpsPrefixedPath(pathname: string): string | null {
  if (!pathname.startsWith('/https://')) {
    return null
  }

  const value = pathname.slice(1)
  return value.length > 'https://'.length ? value : null
}

export function buildCacheControl(profile: CacheProfile): string {
  const policy = CACHE_POLICY[profile]
  const immutable = profile === 'immutable' ? ', immutable' : ''
  return `public, max-age=${policy.browserMaxAge}, s-maxage=${policy.edgeMaxAge}${immutable}, stale-while-revalidate=${policy.staleWhileRevalidate}, stale-if-error=86400`
}

export function buildCdnCacheControl(profile: CacheProfile): string {
  const policy = CACHE_POLICY[profile]
  const immutable = profile === 'immutable' ? ', immutable' : ''
  return `public, max-age=${policy.edgeMaxAge}${immutable}, stale-while-revalidate=${policy.staleWhileRevalidate}, stale-if-error=86400`
}

const REDIRECT_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'raw.githubusercontent.com',
  'gist.githubusercontent.com',
  'codeload.github.com',
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
  'github-releases.githubusercontent.com',
  'media.githubusercontent.com',
])

const USER_AGENT = 'void-gh-speed-up/1.0 (+https://github.com/voidcatcn/void_gh_speed_up)'
const MAX_REDIRECTS = 5
const MAX_REDIRECT_URL_LENGTH = 20_000

export class UpstreamError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'UpstreamError'
    this.code = code
  }
}

function assertSafeUpstreamUrl(value: URL): void {
  if (value.protocol !== 'https:' || value.username || value.password || value.port) {
    throw new UpstreamError('unsafe_upstream_url', 'Unsafe upstream URL')
  }

  if (!REDIRECT_HOSTS.has(value.hostname.toLowerCase())) {
    throw new UpstreamError('upstream_host_rejected', 'Upstream host is not allowed')
  }

  if (value.href.length > MAX_REDIRECT_URL_LENGTH) {
    throw new UpstreamError('upstream_url_too_long', 'Upstream URL is too long')
  }
}

export function makeUpstreamHeaders(options?: {
  range?: string | null
  ifRange?: string | null
  ifNoneMatch?: string | null
  ifModifiedSince?: string | null
  identityEncoding?: boolean
  githubToken?: string
  accept?: string
}): Headers {
  const headers = new Headers({
    Accept: options?.accept ?? 'application/octet-stream',
    'User-Agent': USER_AGENT,
  })

  if (options?.identityEncoding) {
    headers.set('Accept-Encoding', 'identity')
  }

  if (options?.range) {
    headers.set('Range', options.range)
  }

  if (options?.ifRange) {
    headers.set('If-Range', options.ifRange)
  }

  if (options?.ifNoneMatch) {
    headers.set('If-None-Match', options.ifNoneMatch)
  }

  if (options?.ifModifiedSince) {
    headers.set('If-Modified-Since', options.ifModifiedSince)
  }

  if (options?.githubToken) {
    headers.set('Authorization', `Bearer ${options.githubToken}`)
  }

  return headers
}

export interface RedirectedResponse {
  response: Response
  finalUrl: URL
}

export async function fetchWithRedirects(
  input: string | URL,
  init: RequestInit,
  maxRedirects = MAX_REDIRECTS,
): Promise<RedirectedResponse> {
  let currentUrl = input instanceof URL ? new URL(input.href) : new URL(input)
  assertSafeUpstreamUrl(currentUrl)

  for (let redirect = 0; redirect <= maxRedirects; redirect += 1) {
    const headers = new Headers(init.headers)

    // Only send a GitHub credential to the API origin. A redirect must never
    // carry the token to a release CDN or any other allowlisted host.
    if (currentUrl.hostname.toLowerCase() !== 'api.github.com') {
      headers.delete('Authorization')
    }

    const response = await fetch(currentUrl.href, {
      ...init,
      headers,
      redirect: 'manual',
    })

    if (![301, 302, 303, 307, 308].includes(response.status)) {
      return { response, finalUrl: currentUrl }
    }

    const location = response.headers.get('Location')
    await response.body?.cancel()

    if (!location) {
      throw new UpstreamError('redirect_without_location', 'Upstream redirect has no location')
    }

    const nextUrl = new URL(location, currentUrl)
    assertSafeUpstreamUrl(nextUrl)
    currentUrl = nextUrl
  }

  throw new UpstreamError('too_many_redirects', 'Too many upstream redirects')
}

export function isAllowedUpstreamUrl(value: string): boolean {
  try {
    assertSafeUpstreamUrl(new URL(value))
    return true
  } catch {
    return false
  }
}

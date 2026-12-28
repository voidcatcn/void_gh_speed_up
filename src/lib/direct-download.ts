import {
  buildProxyPath,
  normalizeGitHubInput,
  parseHttpsPrefixedPath,
  parseMirrorPath,
} from '../../shared/github-source'

export interface DirectDownloadTarget {
  proxyPath: string
  fileName: string
}

function legacyInput(pathname: string, search: string): string | null {
  if (pathname === '/gh' || pathname === '/gh/') {
    return new URLSearchParams(search).get('url')
  }

  if (!pathname.startsWith('/gh/')) {
    return null
  }

  const rawValue = pathname.slice('/gh/'.length)

  if (!rawValue) {
    return null
  }

  if (/^https?%3A/i.test(rawValue)) {
    try {
      return decodeURIComponent(rawValue)
    } catch {
      return null
    }
  }

  return rawValue
}

export function resolveDirectDownloadTarget(
  pathname: string,
  search = '',
): DirectDownloadTarget | null {
  const input =
    (pathname === '/gh' || pathname === '/gh/'
      ? null
      : parseMirrorPath(pathname) ?? parseHttpsPrefixedPath(pathname)) ??
    legacyInput(pathname, search)

  if (!input) {
    return null
  }

  try {
    const source = normalizeGitHubInput(input)

    if (!source.proxyable) {
      return null
    }

    return {
      proxyPath: buildProxyPath(source.inputUrl),
      fileName: source.fileName ?? source.repo ?? 'GitHub download',
    }
  } catch {
    return null
  }
}

import { describe, expect, it } from 'vitest'
import {
  buildCacheControl,
  buildProxyPath,
  GitHubSourceError,
  normalizeGitHubInput,
  parseHttpsPrefixedPath,
  parseMirrorPath,
  parseReleaseTarget,
} from '../shared/github-source'

describe('normalizeGitHubInput', () => {
  it('accepts a branch source archive', () => {
    const source = normalizeGitHubInput('https://github.com/voidcatcn/void_gh_speed_up/archive/main.zip')

    expect(source.kind).toBe('archive')
    expect(source.owner).toBe('voidcatcn')
    expect(source.repo).toBe('void_gh_speed_up')
    expect(source.ref).toBe('main')
    expect(source.cacheProfile).toBe('mutable')
    expect(source.proxyable).toBe(true)
  })

  it('accepts a tagged tar.gz archive', () => {
    const source = normalizeGitHubInput('https://github.com/voidcatcn/void_gh_speed_up/archive/v1.0.0.tar.gz')

    expect(source.kind).toBe('archive')
    expect(source.ref).toBe('v1.0.0')
    expect(source.fileName).toBe('void_gh_speed_up-v1.0.0.tar.gz')
  })

  it('accepts release assets', () => {
    const source = normalizeGitHubInput(
      'https://github.com/voidcatcn/void_gh_speed_up/releases/download/v1.0.0/void-gh-speed-up-v1.0.0.zip',
    )

    expect(source.kind).toBe('release-asset')
    expect(source.ref).toBe('v1.0.0')
    expect(source.fileName).toBe('void-gh-speed-up-v1.0.0.zip')
    expect(source.cacheProfile).toBe('release')
  })

  it('accepts latest/download release assets with a mutable cache profile', () => {
    const source = normalizeGitHubInput(
      'https://github.com/Atlas-OS/Atlas/releases/latest/download/AtlasManager.exe',
    )

    expect(source.kind).toBe('release-asset')
    expect(source.owner).toBe('Atlas-OS')
    expect(source.repo).toBe('Atlas')
    expect(source.ref).toBe('latest')
    expect(source.fileName).toBe('AtlasManager.exe')
    expect(source.cacheProfile).toBe('mutable')
    expect(source.proxyable).toBe(true)
  })

  it('rewrites a GitHub blob link to raw.githubusercontent.com', () => {
    const source = normalizeGitHubInput('https://github.com/voidcatcn/void_gh_speed_up/blob/main/README.md')

    expect(source.kind).toBe('raw-file')
    expect(source.inputUrl).toBe('https://github.com/voidcatcn/void_gh_speed_up/blob/main/README.md')
    expect(source.fetchUrl).toBe('https://raw.githubusercontent.com/voidcatcn/void_gh_speed_up/main/README.md')
    expect(source.convertedFromBlob).toBe(true)
  })

  it('uses immutable cache policy for a full commit SHA', () => {
    const sha = 'a'.repeat(40)
    const source = normalizeGitHubInput(`https://github.com/voidcatcn/void_gh_speed_up/blob/${sha}/README.md`)

    expect(source.cacheProfile).toBe('immutable')
    expect(buildCacheControl(source.cacheProfile)).toContain('immutable')
    expect(buildCacheControl(source.cacheProfile)).toContain('s-maxage=31536000')
  })

  it('accepts a gist raw file', () => {
    const source = normalizeGitHubInput('https://gist.githubusercontent.com/voidcatcn/73e87450d8d5fbe3a2e638851e83662f/raw/a88efc1ed6010381a3b645db733bce91ebe0703b/index.md')

    expect(source.kind).toBe('gist')
    expect(source.fileName).toBe('index.md')
  })

  it('accepts the documented repository API surface', () => {
    const source = normalizeGitHubInput('https://api.github.com/repos/voidcatcn/void_gh_speed_up')

    expect(source.kind).toBe('api')
    expect(source.proxyable).toBe(true)
    expect(source.owner).toBe('voidcatcn')
  })

  it('marks a repository page as non-downloadable', () => {
    const source = normalizeGitHubInput('https://github.com/voidcatcn/void_gh_speed_up')

    expect(source.kind).toBe('repository')
    expect(source.proxyable).toBe(false)
  })

  it('strips embedded query strings and fragments before caching or validation', () => {
    const source = normalizeGitHubInput(
      'https://github.com/voidcatcn/void_gh_speed_up/blob/main/README.md?plain=1&tab=readme#L2',
    )

    expect(source.inputUrl).toBe('https://github.com/voidcatcn/void_gh_speed_up/blob/main/README.md')
    expect(source.fetchUrl).toBe('https://raw.githubusercontent.com/voidcatcn/void_gh_speed_up/main/README.md')
    expect(source.fileName).toBe('README.md')
  })

  it('strips query strings from API mirror inputs', () => {
    const source = normalizeGitHubInput(
      'https://api.github.com/repos/voidcatcn/void_gh_speed_up?per_page=10&page=2',
    )

    expect(source.kind).toBe('api')
    expect(source.inputUrl).toBe('https://api.github.com/repos/voidcatcn/void_gh_speed_up')
  })

  it.each([
    ['http://github.com/a/b/archive/main.zip', 'https_required'],
    ['https://github.com.evil.example/a/b/archive/main.zip', 'host_not_allowed'],
    ['https://evil.example/github.com/a/b/archive/main.zip', 'host_not_allowed'],
    ['https://user:pass@github.com/a/b/archive/main.zip', 'invalid_url_authority'],
    ['https://github.com:8443/a/b/archive/main.zip', 'invalid_url_authority'],
    ['https://github.com/a/b/issues', 'unsupported_github_path'],
    ['https://github.com/a/b/archive/main.rar', 'unsupported_archive'],
    ['https://github.com/a/b/blob/main/%2E%2E/secret', 'invalid_path'],
    ['https://gist.githubusercontent.com/user/123/not-raw/file.txt', 'unsupported_gist_path'],
    ['https://api.github.com/users/octocat', 'unsupported_api_path'],
    ['https://api.github.com/repos/a/b/issues', 'unsupported_api_path'],
    ['https://raw.githubusercontent.com/a/b/main/README.md', 'host_not_allowed'],
  ])('rejects unsafe or unsupported input %s', (input, code) => {
    expect(() => normalizeGitHubInput(input)).toThrowError(
      expect.objectContaining<Partial<GitHubSourceError>>({ code }),
    )
  })
})

describe('parseReleaseTarget', () => {
  it('accepts owner/repo shorthand', () => {
    expect(parseReleaseTarget('voidcatcn/void_gh_speed_up')).toEqual({
      owner: 'voidcatcn',
      repo: 'void_gh_speed_up',
    })
  })

  it('extracts a release tag from a release page', () => {
    expect(parseReleaseTarget('https://github.com/owner/repo/releases/tag/v1.2.3')).toEqual({
      owner: 'owner',
      repo: 'repo',
      tag: 'v1.2.3',
    })
  })

  it('ignores query parameters on repository and release page targets', () => {
    expect(parseReleaseTarget('voidcatcn/void_gh_speed_up?tab=readme')).toEqual({
      owner: 'voidcatcn',
      repo: 'void_gh_speed_up',
    })
    expect(
      parseReleaseTarget('https://github.com/owner/repo/releases/tag/v1.2.3?tab=readme'),
    ).toEqual({
      owner: 'owner',
      repo: 'repo',
      tag: 'v1.2.3',
    })
    expect(parseReleaseTarget('https://api.github.com/repos/owner/repo?per_page=10')).toEqual({
      owner: 'owner',
      repo: 'repo',
    })
  })

  it('extracts tags from release download links and treats latest/download as latest', () => {
    expect(
      parseReleaseTarget('https://github.com/owner/repo/releases/download/v1.2.3/file.zip'),
    ).toEqual({
      owner: 'owner',
      repo: 'repo',
      tag: 'v1.2.3',
    })
    expect(
      parseReleaseTarget('https://github.com/Atlas-OS/Atlas/releases/latest/download/AtlasManager.exe'),
    ).toEqual({
      owner: 'Atlas-OS',
      repo: 'Atlas',
    })
  })

  it('accepts an API repository URL', () => {
    expect(parseReleaseTarget('https://api.github.com/repos/owner/repo')).toEqual({
      owner: 'owner',
      repo: 'repo',
    })
  })

  it('rejects a non-GitHub release target', () => {
    expect(() => parseReleaseTarget('https://example.com/owner/repo')).toThrowError(
      expect.objectContaining({ code: 'invalid_release_target' }),
    )
  })
})

describe('proxy URL construction', () => {
  it('uses the hostname as the mirror path prefix', () => {
    const input = 'https://github.com/voidcatcn/void_gh_speed_up/releases/download/v1.0.0/void-gh-speed-up-v1.0.0.zip'
    expect(buildProxyPath(input)).toBe('/github.com/voidcatcn/void_gh_speed_up/releases/download/v1.0.0/void-gh-speed-up-v1.0.0.zip')
  })

  it('builds host-based paths for Gist and API mirrors', () => {
    expect(buildProxyPath('https://gist.githubusercontent.com/voidcatcn/abc/raw/file.txt')).toBe(
      '/gist.githubusercontent.com/voidcatcn/abc/raw/file.txt',
    )
    expect(buildProxyPath('https://api.github.com/repos/voidcatcn/void_gh_speed_up')).toBe(
      '/api.github.com/repos/voidcatcn/void_gh_speed_up',
    )
  })
})

describe('parseMirrorPath', () => {
  it('reconstructs approved host-based mirror URLs', () => {
    expect(parseMirrorPath('/github.com/voidcatcn/void_gh_speed_up/archive/main.zip')).toBe(
      'https://github.com/voidcatcn/void_gh_speed_up/archive/main.zip',
    )
    expect(parseMirrorPath('/api.github.com/repos/voidcatcn/void_gh_speed_up')).toBe(
      'https://api.github.com/repos/voidcatcn/void_gh_speed_up',
    )
    expect(parseMirrorPath('/gist.githubusercontent.com/voidcatcn/abc/raw/file.txt')).toBe(
      'https://gist.githubusercontent.com/voidcatcn/abc/raw/file.txt',
    )
  })

  it('rejects unknown hosts and malformed mirror paths', () => {
    expect(parseMirrorPath('/evil.example/github.com/repo.zip')).toBeNull()
    expect(parseMirrorPath('/github.com')).toBeNull()
    expect(parseMirrorPath('/gh/github.com/repo.zip')).toBeNull()
    expect(parseMirrorPath('/')).toBeNull()
  })
})

describe('parseHttpsPrefixedPath', () => {
  it('accepts an unmodified HTTPS URL after the mirror origin', () => {
    expect(parseHttpsPrefixedPath('/https://github.com/voidcatcn/void_gh_speed_up/archive/main.zip')).toBe(
      'https://github.com/voidcatcn/void_gh_speed_up/archive/main.zip',
    )
    expect(parseHttpsPrefixedPath('/https://gist.githubusercontent.com/voidcatcn/abc/raw/file.txt')).toBe(
      'https://gist.githubusercontent.com/voidcatcn/abc/raw/file.txt',
    )
  })

  it('rejects malformed or insecure prefixed paths', () => {
    expect(parseHttpsPrefixedPath('/http://github.com/voidcatcn/void_gh_speed_up')).toBeNull()
    expect(parseHttpsPrefixedPath('/https://')).toBeNull()
    expect(parseHttpsPrefixedPath('/github.com/voidcatcn/void_gh_speed_up')).toBeNull()
  })
})

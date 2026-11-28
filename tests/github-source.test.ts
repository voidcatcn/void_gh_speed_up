import { describe, expect, it } from 'vitest'
import {
  buildCacheControl,
  buildProxyPath,
  GitHubSourceError,
  normalizeGitHubInput,
  parseReleaseTarget,
} from '../shared/github-source'

describe('normalizeGitHubInput', () => {
  it('accepts a branch source archive', () => {
    const source = normalizeGitHubInput('https://github.com/hunshcn/project/archive/master.zip')

    expect(source.kind).toBe('archive')
    expect(source.owner).toBe('hunshcn')
    expect(source.repo).toBe('project')
    expect(source.ref).toBe('master')
    expect(source.cacheProfile).toBe('mutable')
    expect(source.proxyable).toBe(true)
  })

  it('accepts a tagged tar.gz archive', () => {
    const source = normalizeGitHubInput('https://github.com/hunshcn/project/archive/v0.1.0.tar.gz')

    expect(source.kind).toBe('archive')
    expect(source.ref).toBe('v0.1.0')
    expect(source.fileName).toBe('project-v0.1.0.tar.gz')
  })

  it('accepts release assets', () => {
    const source = normalizeGitHubInput(
      'https://github.com/hunshcn/project/releases/download/v0.1.0/example.zip',
    )

    expect(source.kind).toBe('release-asset')
    expect(source.ref).toBe('v0.1.0')
    expect(source.fileName).toBe('example.zip')
    expect(source.cacheProfile).toBe('release')
  })

  it('rewrites a GitHub blob link to raw.githubusercontent.com', () => {
    const source = normalizeGitHubInput('https://github.com/hunshcn/project/blob/123/filename')

    expect(source.kind).toBe('raw-file')
    expect(source.inputUrl).toBe('https://github.com/hunshcn/project/blob/123/filename')
    expect(source.fetchUrl).toBe('https://raw.githubusercontent.com/hunshcn/project/123/filename')
    expect(source.convertedFromBlob).toBe(true)
  })

  it('uses immutable cache policy for a full commit SHA', () => {
    const sha = 'a'.repeat(40)
    const source = normalizeGitHubInput(`https://github.com/hunshcn/project/blob/${sha}/README.md`)

    expect(source.cacheProfile).toBe('immutable')
    expect(buildCacheControl(source.cacheProfile)).toContain('immutable')
    expect(buildCacheControl(source.cacheProfile)).toContain('s-maxage=31536000')
  })

  it('accepts a gist raw file', () => {
    const source = normalizeGitHubInput('https://gist.githubusercontent.com/cielpy/123/raw/cmd.py')

    expect(source.kind).toBe('gist')
    expect(source.fileName).toBe('cmd.py')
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

  it.each([
    ['http://github.com/a/b/archive/main.zip', 'https_required'],
    ['https://github.com.evil.example/a/b/archive/main.zip', 'host_not_allowed'],
    ['https://evil.example/github.com/a/b/archive/main.zip', 'host_not_allowed'],
    ['https://user:pass@github.com/a/b/archive/main.zip', 'invalid_url_authority'],
    ['https://github.com:8443/a/b/archive/main.zip', 'invalid_url_authority'],
    ['https://github.com/a/b/issues', 'unsupported_github_path'],
    ['https://github.com/a/b/archive/main.rar', 'unsupported_archive'],
    ['https://github.com/a/b/archive/main.zip?token=x', 'query_not_allowed'],
    ['https://github.com/a/b/blob/main/%2E%2E/secret', 'invalid_path'],
    ['https://gist.githubusercontent.com/user/123/not-raw/file.txt', 'unsupported_gist_path'],
    ['https://api.github.com/users/octocat', 'unsupported_api_path'],
    ['https://api.github.com/repos/a/b/issues', 'unsupported_api_path'],
    ['https://api.github.com/repos/a/b?per_page=10', 'query_not_allowed'],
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
  it('keeps the approved GitHub URL as the public path', () => {
    const input = 'https://github.com/hunshcn/project/releases/download/v0.1.0/example.zip'
    expect(buildProxyPath(input)).toBe(`/gh/${input}`)
  })
})

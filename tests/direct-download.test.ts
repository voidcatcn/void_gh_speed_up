import { describe, expect, it } from 'vitest'
import { resolveDirectDownloadTarget } from '../src/lib/direct-download'

const releaseUrl =
  'https://github.com/voidcatcn/void_gh_speed_up/releases/download/v1.2.1/void-gh-speed-up-v1.2.1.zip'
const releasePath =
  '/github.com/voidcatcn/void_gh_speed_up/releases/download/v1.2.1/void-gh-speed-up-v1.2.1.zip'

describe('resolveDirectDownloadTarget', () => {
  it('resolves canonical host-based mirror paths', () => {
    expect(resolveDirectDownloadTarget(releasePath)).toEqual({
      proxyPath: releasePath,
      fileName: 'void-gh-speed-up-v1.2.1.zip',
    })
  })

  it('canonicalizes HTTPS-prefixed and legacy gh paths', () => {
    expect(resolveDirectDownloadTarget(`/https://github.com${releasePath.slice('/github.com'.length)}`)).toEqual({
      proxyPath: releasePath,
      fileName: 'void-gh-speed-up-v1.2.1.zip',
    })
    expect(resolveDirectDownloadTarget(`/gh/${releaseUrl}`)).toEqual({
      proxyPath: releasePath,
      fileName: 'void-gh-speed-up-v1.2.1.zip',
    })
    expect(resolveDirectDownloadTarget(`/gh/${encodeURIComponent(releaseUrl)}`)).toEqual({
      proxyPath: releasePath,
      fileName: 'void-gh-speed-up-v1.2.1.zip',
    })
  })

  it('supports legacy gh?url input and strips embedded query strings', () => {
    expect(resolveDirectDownloadTarget('/gh', `?url=${encodeURIComponent(`${releaseUrl}?download=1`)}`)).toEqual({
      proxyPath: releasePath,
      fileName: 'void-gh-speed-up-v1.2.1.zip',
    })
    expect(resolveDirectDownloadTarget(releasePath, '?download=1&mirror=cf')).toEqual({
      proxyPath: releasePath,
      fileName: 'void-gh-speed-up-v1.2.1.zip',
    })
  })

  it('ignores non-download and unsafe paths', () => {
    expect(resolveDirectDownloadTarget('/')).toBeNull()
    expect(resolveDirectDownloadTarget('/docs/')).toBeNull()
    expect(resolveDirectDownloadTarget('/assets/main.js')).toBeNull()
    expect(resolveDirectDownloadTarget('/github.com/only-owner')).toBeNull()
    expect(resolveDirectDownloadTarget('/gh/https://evil.example/file.zip')).toBeNull()
  })
})

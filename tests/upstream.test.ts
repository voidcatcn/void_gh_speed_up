import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fetchWithRedirects,
  makeUpstreamHeaders,
  UpstreamError,
} from '../worker/upstream'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchWithRedirects', () => {
  it('does not leak a GitHub token to a release CDN redirect', async () => {
    const calls: Array<{ authorization: string | null; url: string }> = []
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : input.toString()
      const headers = new Headers(init?.headers)
      calls.push({ authorization: headers.get('Authorization'), url })

      if (calls.length === 1) {
        return new Response(null, {
          status: 302,
          headers: { Location: 'https://release-assets.githubusercontent.com/asset/file.zip?signature=ok' },
        })
      }

      return new Response('ok', { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const headers = makeUpstreamHeaders({ githubToken: 'secret-token' })
    const result = await fetchWithRedirects('https://api.github.com/repos/a/b/releases', { headers })

    expect(result.response.status).toBe(200)
    expect(calls[0]?.authorization).toBe('Bearer secret-token')
    expect(calls[1]?.authorization).toBeNull()
  })

  it('rejects a redirect to an unknown host', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(null, {
        status: 302,
        headers: { Location: 'https://attacker.example/file.zip' },
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchWithRedirects('https://github.com/a/b/archive/main.zip', {})).rejects.toThrow(
      expect.objectContaining<Partial<UpstreamError>>({ code: 'upstream_host_rejected' }),
    )
  })

  it('rejects an insecure redirect', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(null, {
        status: 302,
        headers: { Location: 'http://github.com/a/b/archive/main.zip' },
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchWithRedirects('https://github.com/a/b/archive/main.zip', {})).rejects.toThrow(
      expect.objectContaining<Partial<UpstreamError>>({ code: 'unsafe_upstream_url' }),
    )
  })
})

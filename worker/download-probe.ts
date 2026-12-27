import type { ResolvedSource } from '../shared/types'
import { parseContentLength } from './http'
import { fetchWithRedirects, makeUpstreamHeaders } from './upstream'

export interface UpstreamProbe {
  finalUrl: URL
  response: Response
  size: number
  etag: string | null
  lastModified: string | null
}

export async function probeUpstream(source: ResolvedSource): Promise<UpstreamProbe | null> {
  const headers = makeUpstreamHeaders({
    identityEncoding: true,
    accept: source.kind === 'api' ? 'application/vnd.github+json' : 'application/octet-stream',
  })
  const result = await fetchWithRedirects(source.fetchUrl, { method: 'HEAD', headers })
  const size = parseContentLength(result.response.headers)

  if (!result.response.ok || size === null) {
    await result.response.body?.cancel()
    return null
  }

  return {
    finalUrl: result.finalUrl,
    response: result.response,
    size,
    etag: result.response.headers.get('ETag'),
    lastModified: result.response.headers.get('Last-Modified'),
  }
}

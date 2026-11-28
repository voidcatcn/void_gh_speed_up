export type SourceKind =
  | 'archive'
  | 'release-asset'
  | 'raw-file'
  | 'gist'
  | 'api'
  | 'repository'
  | 'release-page'

export type CacheProfile = 'immutable' | 'release' | 'mutable' | 'api'

export interface ResolvedSource {
  inputUrl: string
  fetchUrl: string
  kind: SourceKind
  cacheProfile: CacheProfile
  proxyable: boolean
  owner?: string
  repo?: string
  ref?: string
  fileName?: string
  convertedFromBlob: boolean
}

export interface ResolveResponse {
  ok: true
  source: {
    kind: SourceKind
    owner?: string
    repo?: string
    ref?: string
    fileName?: string
    proxyable: boolean
    proxyPath: string | null
    cacheProfile: CacheProfile
    browserMaxAge: number
    edgeMaxAge: number
    convertedFromBlob: boolean
  }
}

export interface ReleaseTarget {
  owner: string
  repo: string
  tag?: string
}

export interface ReleaseAsset {
  name: string
  size: number
  downloadCount: number
  contentType: string | null
  proxyPath: string
}

export interface ReleaseInfo {
  owner: string
  repo: string
  tag: string
  name: string
  publishedAt: string | null
  prerelease: boolean
  htmlUrl: string
  sourceArchivePaths: {
    zip: string
    tarGz: string
  }
  assets: ReleaseAsset[]
  truncated: boolean
}

export interface ReleaseResponse {
  ok: true
  release: ReleaseInfo
}

export interface ApiErrorBody {
  ok: false
  error: {
    code: string
    message: string
  }
}

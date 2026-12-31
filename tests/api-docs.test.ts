import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const openApiPath = new URL('../public/openapi.json', import.meta.url)
const markdownPath = new URL('../docs/API.md', import.meta.url)
const docsPagePath = new URL('../docs/index.html', import.meta.url)

function readJson<T>(url: URL): T {
  return JSON.parse(readFileSync(url, 'utf8')) as T
}

function resolvePointer(document: unknown, pointer: string): unknown {
  return pointer
    .replace(/^#\//, '')
    .split('/')
    .reduce<unknown>((current, segment) => {
      if (!current || typeof current !== 'object') {
        return undefined
      }

      return (current as Record<string, unknown>)[segment.replaceAll('~1', '/').replaceAll('~0', '~')]
    }, document)
}

function collectRefs(value: unknown, refs: string[] = []): string[] {
  if (!value || typeof value !== 'object') {
    return refs
  }

  if ('$ref' in value && typeof value.$ref === 'string' && value.$ref.startsWith('#/')) {
    refs.push(value.$ref)
  }

  for (const child of Object.values(value)) {
    collectRefs(child, refs)
  }

  return refs
}

describe('API documentation', () => {
  it('ships a parseable OpenAPI 3.1 document', () => {
    const spec = readJson<Record<string, unknown>>(openApiPath)

    expect(spec.openapi).toBe('3.1.0')
    expect(Object.keys(spec.paths as Record<string, unknown>).sort()).toEqual([
      '/api/download-access',
      '/api/health',
      '/api/release',
      '/api/resolve',
    ])
    expect(JSON.stringify(spec)).toContain('"rangeMode"')
  })

  it('has no unresolved local OpenAPI references', () => {
    const spec = readJson<Record<string, unknown>>(openApiPath)

    for (const ref of collectRefs(spec)) {
      expect(resolvePointer(spec, ref), ref).toBeDefined()
    }
  })

  it('documents the current host-based mirror and JSON APIs', () => {
    const markdown = readFileSync(markdownPath, 'utf8')

    expect(markdown).toContain('/github.com/{owner}/{repo}/releases/download/{tag}/{asset}')
    expect(markdown).toContain('/github.com/{owner}/{repo}/releases/latest/download/{asset}')
    expect(markdown).toContain('https://<domain>/https://github.com')
    expect(markdown).toContain('GET /api/health')
    expect(markdown).toContain('GET /api/resolve')
    expect(markdown).toContain('GET /api/release')
    expect(markdown).toContain('POST /api/download-access')
    expect(markdown).not.toContain('GET  /gh/https://github.com')
  })

  it('documents query-string stripping and the latest/download route', () => {
    const spec = readJson<Record<string, unknown>>(openApiPath)
    const serialized = JSON.stringify(spec)

    expect(serialized).toContain('/releases/latest/download/{asset}')
    expect(serialized).toContain('query string inside the GitHub URL is stripped')
  })

  it('documents large-file Turnstile verification and its CSP sources', () => {
    const spec = readJson<Record<string, unknown>>(openApiPath)
    const serialized = JSON.stringify(spec)
    const markdown = readFileSync(markdownPath, 'utf8')
    const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')

    expect(serialized).toContain('/api/download-access')
    expect(serialized).toContain('X-Captcha-Required')
    expect(serialized).toContain('captchaRequired')
    expect(serialized).toContain('browserNavigation')
    expect(serialized).toContain('downloadPath')
    expect(serialized).toContain('/__download/')
    expect(serialized).toContain('52428800')
    expect(markdown).toContain('52428800')
    expect(markdown).toContain('captcha_required')
    expect(markdown).toContain('X-Captcha-Required: 1')
    expect(markdown).toContain('void_download_pass')
    expect(headers).toContain('https://challenges.cloudflare.com')
  })

  it('ships a standalone documentation page entry', () => {
    const page = readFileSync(docsPagePath, 'utf8')
    const siteLinks = readFileSync(new URL('../src/lib/site-links.ts', import.meta.url), 'utf8')

    expect(page).toContain('/src/docs/main.ts')
    expect(page).toContain('API 文档')
    expect(siteLinks).toContain("API_DOCS_URL = '/docs/'")
  })
})

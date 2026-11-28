import { describe, expect, it } from 'vitest'
import { getRuntimeConfig, type Env } from '../worker/env'

const baseEnv = { ASSETS: {} } as Env

describe('runtime concurrency configuration', () => {
  it('defaults to the six-connection Worker ceiling', () => {
    expect(getRuntimeConfig(baseEnv).rangeConcurrency).toBe(6)
  })

  it('allows lower concurrency for constrained deployments', () => {
    expect(getRuntimeConfig({ ...baseEnv, RANGE_CONCURRENCY: '3' }).rangeConcurrency).toBe(3)
  })

  it('clamps unsafe or oversized concurrency values to six', () => {
    expect(getRuntimeConfig({ ...baseEnv, RANGE_CONCURRENCY: '32' }).rangeConcurrency).toBe(6)
    expect(getRuntimeConfig({ ...baseEnv, RANGE_CONCURRENCY: '1' }).rangeConcurrency).toBe(2)
  })

  it('keeps tuned range limits available while defaulting to single-stream mode', () => {
    const config = getRuntimeConfig(baseEnv)
    expect(config.multiThreadMinBytes).toBe(4 * 1024 * 1024)
    expect(config.multiThreadMaxBytes).toBe(32 * 1024 * 1024)
    expect(config.rangePartBytes).toBe(2 * 1024 * 1024)
    expect(config.rangeDownloadMode).toBe('single')
  })

  it('enables multi-range downloads only when explicitly requested', () => {
    expect(getRuntimeConfig({ ...baseEnv, RANGE_MODE: 'range' }).rangeDownloadMode).toBe('range')
    expect(getRuntimeConfig({ ...baseEnv, RANGE_MODE: 'single' }).rangeDownloadMode).toBe('single')
    expect(getRuntimeConfig({ ...baseEnv, RANGE_MODE: 'invalid' }).rangeDownloadMode).toBe('single')
  })
})

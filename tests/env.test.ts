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

  it('enables six-way range downloads for files up to 32 MiB by default', () => {
    const config = getRuntimeConfig(baseEnv)
    expect(config.multiThreadMinBytes).toBe(4 * 1024 * 1024)
    expect(config.multiThreadMaxBytes).toBe(32 * 1024 * 1024)
    expect(config.rangePartBytes).toBe(2 * 1024 * 1024)
  })
})

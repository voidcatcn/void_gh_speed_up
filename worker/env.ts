export interface RateLimiterBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

export interface Env {
  ASSETS: Fetcher
  GITHUB_TOKEN?: string
  ALLOWED_ORIGINS?: string
  MAX_DOWNLOAD_BYTES?: string
  MULTI_THREAD_MIN_BYTES?: string
  MULTI_THREAD_MAX_BYTES?: string
  RANGE_PART_BYTES?: string
  RANGE_CONCURRENCY?: string
  RANGE_MODE?: string
  API_TIMEOUT_MS?: string
  CAPTCHA_THRESHOLD_BYTES?: string
  TURNSTILE_SECRET_KEY?: string
  DOWNLOAD_RATE_LIMITER?: RateLimiterBinding
  API_RATE_LIMITER?: RateLimiterBinding
}

function integer(value: string | undefined, fallback: number, min: number, max: number): number {
  if (!value) {
    return fallback
  }

  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback
}

export function getRuntimeConfig(env: Env) {
  return {
    maxDownloadBytes: integer(env.MAX_DOWNLOAD_BYTES, 536_870_912, 1_048_576, 536_870_912),
    multiThreadMinBytes: integer(env.MULTI_THREAD_MIN_BYTES, 4_194_304, 1_048_576, 67_108_864),
    multiThreadMaxBytes: integer(env.MULTI_THREAD_MAX_BYTES, 33_554_432, 1_048_576, 536_870_912),
    rangePartBytes: integer(env.RANGE_PART_BYTES, 2_097_152, 524_288, 8_388_608),
    rangeConcurrency: integer(env.RANGE_CONCURRENCY, 6, 2, 6),
    rangeDownloadMode: env.RANGE_MODE === 'range' ? 'range' : 'single',
    apiTimeoutMs: integer(env.API_TIMEOUT_MS, 15_000, 3_000, 30_000),
    captchaThresholdBytes: integer(env.CAPTCHA_THRESHOLD_BYTES, 52_428_800, 1_048_576, 536_870_912),
  }
}

export function getAllowedOrigins(env: Env): string[] {
  return (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => /^https:\/\/[^/\s]+$/.test(origin))
}

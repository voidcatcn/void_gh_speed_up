export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B'
  }

  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** exponent
  return `${value >= 100 || exponent === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exponent]}`
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

export function formatDate(value: string | null): string {
  if (!value) {
    return '未标注发布时间'
  }

  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(value))
}

export function absoluteProxyUrl(path: string): string {
  return `${window.location.origin}${path}`
}

export function friendlyFetchError(error: unknown): string {
  if (error instanceof TypeError) {
    return '网络连接失败，请检查 Worker 是否已启动。'
  }

  return error instanceof Error ? error.message : '发生未知错误。'
}

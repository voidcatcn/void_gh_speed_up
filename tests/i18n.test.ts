import { describe, expect, it } from 'vitest'
import enUS from '../src/i18n/messages/en-US'
import zhCN from '../src/i18n/messages/zh-CN'

function leafKeys(value: unknown, prefix = ''): string[] {
  if (!value || typeof value !== 'object') {
    return [prefix]
  }

  return Object.entries(value).flatMap(([key, child]) =>
    leafKeys(child, prefix ? `${prefix}.${key}` : key),
  )
}

describe('i18n message catalogs', () => {
  it('have identical key sets', () => {
    expect(leafKeys(enUS).sort()).toEqual(leafKeys(zhCN).sort())
  })

  it('do not contain empty translations', () => {
    for (const catalog of [zhCN, enUS]) {
      for (const key of leafKeys(catalog)) {
        const value = key.split('.').reduce<unknown>(
          (current, part) => (current as Record<string, unknown>)?.[part],
          catalog,
        )
        expect(typeof value, key).toBe('string')
        expect((value as string).trim().length, key).toBeGreaterThan(0)
      }
    }
  })
})

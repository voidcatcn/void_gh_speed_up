import { createI18n } from 'vue-i18n'
import enUS from './messages/en-US'
import zhCN from './messages/zh-CN'

export const SUPPORTED_LOCALES = ['zh-CN', 'en-US'] as const
export type AppLocale = (typeof SUPPORTED_LOCALES)[number]

const LOCALE_STORAGE_KEY = 'void-gh-locale'

function normalizeLocale(value: string | null | undefined): AppLocale | null {
  const normalized = value?.trim().toLowerCase()

  if (!normalized) {
    return null
  }

  if (normalized === 'zh' || normalized.startsWith('zh-')) {
    return 'zh-CN'
  }

  if (normalized === 'en' || normalized.startsWith('en-')) {
    return 'en-US'
  }

  return null
}

function detectInitialLocale(): AppLocale {
  if (typeof window === 'undefined') {
    return 'zh-CN'
  }

  const queryLocale = normalizeLocale(new URLSearchParams(window.location.search).get('lang'))

  if (queryLocale) {
    return queryLocale
  }

  try {
    const storedLocale = normalizeLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY))

    if (storedLocale) {
      return storedLocale
    }
  } catch {
    // Storage can be unavailable in privacy-restricted contexts.
  }

  for (const language of window.navigator.languages ?? [window.navigator.language]) {
    const browserLocale = normalizeLocale(language)

    if (browserLocale) {
      return browserLocale
    }
  }

  return 'zh-CN'
}

export const i18n = createI18n({
  legacy: false,
  locale: detectInitialLocale(),
  fallbackLocale: 'zh-CN',
  messages: {
    'zh-CN': zhCN,
    'en-US': enUS,
  },
  missingWarn: false,
  fallbackWarn: false,
})

export function setLocale(locale: AppLocale): void {
  i18n.global.locale.value = locale

  if (typeof window === 'undefined') {
    return
  }

  document.documentElement.lang = locale

  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    // Language still works for the current page when storage is unavailable.
  }

  const url = new URL(window.location.href)
  url.searchParams.set('lang', locale === 'en-US' ? 'en' : 'zh')
  window.history.replaceState(window.history.state, '', url)
}

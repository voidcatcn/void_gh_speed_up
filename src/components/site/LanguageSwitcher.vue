<script setup lang="ts">
import { Languages } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { setLocale, type AppLocale } from '@/i18n'
import { cn } from '@/lib/utils'

const { locale, t } = useI18n()

function changeLocale(nextLocale: AppLocale): void {
  if (locale.value !== nextLocale) {
    setLocale(nextLocale)
  }
}
</script>

<template>
  <div
    class="inline-flex h-9 shrink-0 items-center rounded-xl border border-border bg-background/50 p-0.5"
    role="group"
    :aria-label="t('common.switchLanguage')"
  >
    <Languages class="mx-1.5 hidden size-3.5 text-muted-foreground sm:block" aria-hidden="true" />
    <button
      type="button"
      class="h-8 rounded-[0.6rem] px-2.5 text-[10px] font-bold transition-colors"
      :class="cn(locale === 'zh-CN' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')"
      :aria-label="t('common.chinese')"
      :aria-pressed="locale === 'zh-CN'"
      @click="changeLocale('zh-CN')"
    >
      中
    </button>
    <button
      type="button"
      class="h-8 rounded-[0.6rem] px-2.5 text-[10px] font-bold transition-colors"
      :class="cn(locale === 'en-US' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')"
      :aria-label="t('common.english')"
      :aria-pressed="locale === 'en-US'"
      @click="changeLocale('en-US')"
    >
      EN
    </button>
  </div>
</template>

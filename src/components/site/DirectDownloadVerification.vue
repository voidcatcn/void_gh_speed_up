<script setup lang="ts">
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { AlertCircle, ArrowLeft, LoaderCircle, RefreshCw, ShieldCheck } from '@lucide/vue'
import BrandMark from '@/components/icons/BrandMark.vue'
import { Button } from '@/components/ui/button'
import { useDownloadVerification } from '@/composables/useDownloadVerification'
import DownloadVerificationDialog from './DownloadVerificationDialog.vue'
import LanguageSwitcher from './LanguageSwitcher.vue'

const props = defineProps<{
  proxyPath: string
  fileName: string
}>()

const { t } = useI18n()
const {
  busyPath,
  dialogOpen,
  pending,
  verifying,
  dialogError,
  accessError,
  resetSignal,
  siteKey,
  beginDownload,
  submitTurnstileToken,
  closeDialog,
} = useDownloadVerification()

function start(): void {
  void beginDownload(props.proxyPath, props.fileName, { notifyOnError: false })
}

onMounted(start)

function backHome(): void {
  if (verifying.value) {
    return
  }

  closeDialog()
  window.location.assign('/')
}
</script>

<template>
  <div class="site-shell relative flex min-h-screen flex-col overflow-hidden">
    <div class="ambient ambient-one" aria-hidden="true" />
    <div class="ambient ambient-two" aria-hidden="true" />
    <div class="ambient ambient-three" aria-hidden="true" />

    <header class="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
      <a href="/" class="group flex min-w-0 items-center gap-3">
        <BrandMark class="size-10 shrink-0 transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105" />
        <span class="flex min-w-0 flex-col">
          <span class="truncate font-display text-[15px] font-bold tracking-[0.16em] text-foreground">VOID / GH</span>
          <span class="truncate text-[10px] font-semibold tracking-[0.2em] text-muted-foreground">EDGE ACCELERATOR</span>
        </span>
      </a>
      <LanguageSwitcher />
    </header>

    <main class="relative z-10 flex flex-1 items-center justify-center px-4 py-10 sm:py-16">
      <section
        class="w-full max-w-md overflow-hidden rounded-[1.6rem] border border-white/10 bg-[#0d151b]/95 shadow-[0_36px_100px_-30px_rgba(0,0,0,1)]"
        aria-labelledby="direct-verification-title"
      >
        <div class="p-6 text-center sm:p-8">
          <div class="mx-auto grid size-14 place-items-center rounded-2xl border border-primary/20 bg-primary/[0.08] text-primary">
            <ShieldCheck class="size-6" />
          </div>
          <p class="mt-5 text-[10px] font-bold tracking-[0.16em] text-primary">CLOUDFLARE TURNSTILE</p>
          <h1 id="direct-verification-title" class="mt-2 text-xl font-semibold text-foreground">
            {{ t('verification.directTitle') }}
          </h1>
          <p class="mt-3 text-sm leading-6 text-muted-foreground">
            {{ t('verification.directDescription') }}
          </p>

          <div class="mt-5 rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-3.5 text-left">
            <p class="truncate text-xs font-semibold text-foreground" :title="fileName">{{ fileName }}</p>
            <p class="mt-1 break-all font-mono text-[10px] leading-5 text-muted-foreground">{{ proxyPath }}</p>
          </div>

          <div v-if="accessError" class="mt-5 flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/[0.06] p-3.5 text-left text-xs leading-5 text-red-200" role="alert">
            <AlertCircle class="mt-0.5 size-4 shrink-0" />
            <p>{{ accessError }}</p>
          </div>

          <div v-else-if="!dialogOpen" class="mt-5 flex items-center justify-center gap-2 text-xs text-primary" aria-live="polite">
            <LoaderCircle class="size-4 animate-spin" />
            {{ busyPath ? t('verification.preparing') : t('verification.startingDownload') }}
          </div>

          <div class="mt-6 flex flex-wrap items-center justify-center gap-2 border-t border-white/[0.07] pt-5">
            <Button v-if="accessError" size="sm" :disabled="Boolean(busyPath)" @click="start">
              <RefreshCw />
              {{ t('verification.retry') }}
            </Button>
            <Button variant="ghost" size="sm" @click="backHome">
              <ArrowLeft />
              {{ t('verification.backHome') }}
            </Button>
          </div>
        </div>
      </section>
    </main>

    <DownloadVerificationDialog
      :open="dialogOpen"
      :site-key="siteKey"
      :file-name="pending?.fileName ?? fileName"
      :size="pending?.size"
      :threshold-bytes="pending?.thresholdBytes ?? 52428800"
      :captcha-configured="pending?.captchaConfigured ?? false"
      :verifying="verifying"
      :error="dialogError"
      :reset-signal="resetSignal"
      :close-label="t('verification.backHome')"
      @verified="submitTurnstileToken"
      @close="backHome"
    />
  </div>
</template>

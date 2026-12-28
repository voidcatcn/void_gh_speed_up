<script setup lang="ts">
import { ref, watch } from 'vue'
import { AlertCircle, LoaderCircle, LockKeyhole, ShieldCheck, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { formatBytes } from '@/lib/format'
import TurnstileWidget from './TurnstileWidget.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    siteKey: string
    fileName?: string
    size?: number | null
    thresholdBytes: number
    captchaConfigured: boolean
    verifying: boolean
    error: string
    resetSignal: number
    closeLabel?: string
  }>(),
  {
    fileName: '',
    size: null,
    closeLabel: '',
  },
)

const emit = defineEmits<{
  verified: [token: string]
  close: []
}>()

const { t } = useI18n()
const widgetError = ref('')

watch(
  () => [props.open, props.resetSignal] as const,
  ([open]) => {
    if (open) {
      widgetError.value = ''
    }
  },
)

function handleVerified(token: string): void {
  widgetError.value = ''
  emit('verified', token)
}
</script>

<template>
  <Teleport to="body">
    <Transition name="result">
      <div v-if="open" class="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center" @click.self="emit('close')">
        <section
          class="relative w-full max-w-md overflow-hidden rounded-[1.6rem] border border-white/10 bg-[#0d151b] shadow-[0_36px_100px_-30px_rgba(0,0,0,1)]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="download-verification-title"
        >
          <div class="flex items-start justify-between gap-4 border-b border-white/[0.07] p-5">
            <div class="flex items-center gap-3">
              <div class="grid size-10 shrink-0 place-items-center rounded-xl border border-primary/20 bg-primary/[0.08] text-primary">
                <ShieldCheck class="size-5" />
              </div>
              <div>
                <p class="text-[10px] font-bold tracking-[0.16em] text-primary">CLOUDFLARE TURNSTILE</p>
                <h2 id="download-verification-title" class="mt-1 text-base font-semibold text-foreground">{{ t('verification.title') }}</h2>
              </div>
            </div>
            <button
              type="button"
              class="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition hover:bg-white/[0.06] hover:text-foreground disabled:opacity-40"
              :disabled="verifying"
              :aria-label="closeLabel || t('verification.cancel')"
              @click="emit('close')"
            >
              <X class="size-4" />
            </button>
          </div>

          <div class="p-5">
            <p class="text-sm leading-6 text-muted-foreground">
              {{
                size === null
                  ? t('verification.unknownSize', { threshold: formatBytes(props.thresholdBytes) })
                  : t('verification.description', { threshold: formatBytes(props.thresholdBytes), minutes: 15 })
              }}
            </p>

            <div v-if="fileName || size !== null" class="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-3">
              <p v-if="fileName" class="truncate text-xs font-semibold text-foreground" :title="fileName">{{ fileName }}</p>
              <p v-if="size !== null" class="mt-1 text-[10px] text-muted-foreground">{{ t('verification.fileSize', { size: formatBytes(size) }) }}</p>
            </div>

            <div v-if="siteKey && captchaConfigured" class="mt-5">
              <p class="mb-3 text-xs text-muted-foreground">{{ t('verification.hint') }}</p>
              <TurnstileWidget
                :site-key="siteKey"
                :reset-signal="resetSignal"
                @verified="handleVerified"
                @expired="widgetError = t('verification.expired')"
                @failed="widgetError = t('verification.loadFailed')"
              />
            </div>

            <div v-else class="mt-5 flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-3.5 text-xs leading-5 text-amber-100/90">
              <AlertCircle class="mt-0.5 size-4 shrink-0" />
              <p>{{ t('verification.notConfigured') }}</p>
            </div>

            <div v-if="verifying" class="mt-4 flex items-center gap-2 text-xs text-primary">
              <LoaderCircle class="size-4 animate-spin" />
              {{ t('verification.verifying') }}
            </div>

            <div v-if="error || widgetError" class="mt-4 flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/[0.06] p-3 text-xs leading-5 text-red-200" role="alert">
              <AlertCircle class="mt-0.5 size-4 shrink-0" />
              <p>{{ error || widgetError }}</p>
            </div>

            <div class="mt-5 flex items-center justify-between gap-3 border-t border-white/[0.07] pt-4">
              <span class="inline-flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <LockKeyhole class="size-3" />
                HttpOnly · 15 min
              </span>
              <Button variant="ghost" size="sm" :disabled="verifying" @click="emit('close')">
                {{ closeLabel || t('verification.cancel') }}
              </Button>
            </div>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

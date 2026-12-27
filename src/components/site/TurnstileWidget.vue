<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    siteKey: string
    resetSignal?: number
    action?: string
  }>(),
  {
    resetSignal: 0,
    action: 'download',
  },
)

const emit = defineEmits<{
  verified: [token: string]
  expired: []
  failed: []
}>()

const container = ref<HTMLElement | null>(null)
let widgetId: string | undefined
let scriptPromise: Promise<void> | null = null

function loadTurnstileScript(): Promise<void> {
  if (window.turnstile) {
    return Promise.resolve()
  }

  if (scriptPromise) {
    return scriptPromise
  }

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-void-turnstile]')
    const script = existing ?? document.createElement('script')

    script.addEventListener('load', () => resolve(), { once: true })
    script.addEventListener('error', () => {
      scriptPromise = null
      script.remove()
      reject(new Error('Turnstile script failed to load'))
    }, { once: true })

    if (!existing) {
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.defer = true
      script.dataset.voidTurnstile = 'true'
      document.head.appendChild(script)
    }
  })

  return scriptPromise
}

onMounted(async () => {
  try {
    await loadTurnstileScript()

    if (!window.turnstile || !container.value) {
      throw new Error('Turnstile API unavailable')
    }

    widgetId = window.turnstile.render(container.value, {
      sitekey: props.siteKey,
      action: props.action,
      theme: 'dark',
      size: 'flexible',
      appearance: 'always',
      callback: (token) => emit('verified', token),
      'expired-callback': () => emit('expired'),
      'error-callback': () => emit('failed'),
      'timeout-callback': () => emit('expired'),
    })
  } catch {
    emit('failed')
  }
})

watch(
  () => props.resetSignal,
  () => {
    if (widgetId) {
      window.turnstile?.reset(widgetId)
    }
  },
)

onBeforeUnmount(() => {
  if (widgetId) {
    window.turnstile?.remove(widgetId)
    widgetId = undefined
  }
})
</script>

<template>
  <div ref="container" class="flex min-h-[4.25rem] w-full items-center justify-center overflow-hidden rounded-2xl border border-white/[0.07] bg-black/20 p-3" />
</template>

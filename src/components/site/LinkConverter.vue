<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  AlertCircle,
  ArrowUpRight,
  Braces,
  Check,
  Copy,
  Download,
  FileArchive,
  FileCode2,
  FolderGit2,
  GitCommitHorizontal,
  Link2,
  LoaderCircle,
  PackageOpen,
  ShieldCheck,
} from '@lucide/vue'
import { toast } from 'vue-sonner'
import {
  buildProxyPath,
  CACHE_POLICY,
  GitHubSourceError,
  normalizeGitHubInput,
} from '../../../shared/github-source'
import type { ResolvedSource } from '../../../shared/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { copyText } from '@/lib/clipboard'
import { useDownloadVerification } from '@/composables/useDownloadVerification'
import DownloadVerificationDialog from './DownloadVerificationDialog.vue'

interface ConversionResult {
  proxyPath: string
  proxyUrl: string
  source: ResolvedSource
}

const props = defineProps<{
  requestId?: number
  requestUrl?: string
}>()

const emit = defineEmits<{
  'open-release': [url: string]
}>()

const input = ref('')
const result = ref<ConversionResult | null>(null)
const error = ref('')
const copied = ref(false)
const { t, te } = useI18n()
const {
  busyPath,
  dialogOpen,
  pending,
  verifying,
  dialogError,
  resetSignal,
  siteKey,
  beginDownload,
  submitTurnstileToken,
  closeDialog,
} = useDownloadVerification()

const examples = [
  {
    labelKey: 'converter.examples.branch',
    value: 'https://github.com/voidcatcn/void_gh_speed_up/archive/main.zip',
    icon: FolderGit2,
  },
  {
    labelKey: 'converter.examples.releaseSource',
    value: 'https://github.com/voidcatcn/void_gh_speed_up/archive/v1.2.0.tar.gz',
    icon: FileArchive,
  },
  {
    labelKey: 'converter.examples.releaseAsset',
    value: 'https://github.com/voidcatcn/void_gh_speed_up/releases/download/v1.2.0/void-gh-speed-up-v1.2.0.zip',
    icon: PackageOpen,
  },
  {
    labelKey: 'converter.examples.latestRelease',
    value: 'https://github.com/Atlas-OS/Atlas/releases/latest/download/AtlasManager.exe',
    icon: Download,
  },
  {
    labelKey: 'converter.examples.commit',
    value: 'https://github.com/voidcatcn/void_gh_speed_up/blob/main/README.md',
    icon: GitCommitHorizontal,
  },
  {
    labelKey: 'converter.examples.gist',
    value: 'https://gist.githubusercontent.com/voidcatcn/73e87450d8d5fbe3a2e638851e83662f/raw/a88efc1ed6010381a3b645db733bce91ebe0703b/index.md',
    icon: FileCode2,
  },
  {
    labelKey: 'converter.examples.api',
    value: 'https://api.github.com/repos/voidcatcn/void_gh_speed_up',
    icon: Braces,
  },
]

const cacheLabel = computed(() => {
  if (!result.value) {
    return ''
  }

  const profile = result.value.source.cacheProfile
  const labelKeys = {
    immutable: 'converter.cache.immutable',
    release: 'converter.cache.release',
    mutable: 'converter.cache.mutable',
    api: 'converter.cache.api',
  } as const

  return t(labelKeys[profile])
})

const sourceKindLabel = computed(() =>
  result.value ? t(`sourceKind.${result.value.source.kind}`) : '',
)

const browserCacheSeconds = computed(() =>
  result.value ? CACHE_POLICY[result.value.source.cacheProfile].browserMaxAge : 0,
)

const edgeCacheSeconds = computed(() =>
  result.value ? CACHE_POLICY[result.value.source.cacheProfile].edgeMaxAge : 0,
)

function convert(value = input.value): void {
  error.value = ''
  copied.value = false

  try {
    const source = normalizeGitHubInput(value)

    if (!source.proxyable) {
      input.value = source.inputUrl
      result.value = null
      error.value = ''
      emit('open-release', source.inputUrl)
      return
    }

    const proxyPath = buildProxyPath(source.inputUrl)
    input.value = value
    result.value = {
      source,
      proxyPath,
      proxyUrl: `${window.location.origin}${proxyPath}`,
    }
  } catch (caught) {
    result.value = null

    if (caught instanceof GitHubSourceError) {
      const errorKey = `errors.${caught.code}`
      error.value = te(errorKey) ? t(errorKey) : t('errors.invalid_link')
    } else {
      error.value = t('errors.invalid_link')
    }
  }
}

function useExample(value: string): void {
  input.value = value
  convert(value)
}

watch(
  () => props.requestId,
  () => {
    if (props.requestId && props.requestUrl) {
      input.value = props.requestUrl
      convert(props.requestUrl)
    }
  },
  { immediate: true, flush: 'post' },
)

async function copyProxyUrl(): Promise<void> {
  if (!result.value) {
    return
  }

  try {
    await copyText(result.value.proxyUrl)
    copied.value = true
    toast.success(t('converter.toastCopied'))
    window.setTimeout(() => {
      copied.value = false
    }, 1800)
  } catch (caught) {
    toast.error(t('errors.clipboard'))
  }
}

function secondsLabel(seconds: number): string {
  if (seconds >= 86_400) {
    return t('converter.days', { count: Math.round(seconds / 86_400) })
  }

  return t('converter.minutes', { count: Math.round(seconds / 60) })
}
</script>

<template>
  <div>
    <form class="space-y-4" @submit.prevent="convert()">
      <div class="relative">
        <Link2 class="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          v-model="input"
          :aria-label="t('converter.inputAria')"
          autocomplete="off"
          :placeholder="t('converter.placeholder')"
          class="h-14 rounded-2xl pl-11 pr-28 font-mono text-[12px] sm:text-[13px]"
        />
        <Button type="submit" size="sm" class="absolute right-2 top-1/2 z-10 -translate-y-1/2">
          {{ t('converter.submit') }}
          <ArrowUpRight />
        </Button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <span class="mr-1 text-[11px] font-semibold text-muted-foreground">{{ t('converter.examplesLabel') }}</span>
        <button
          v-for="example in examples"
          :key="example.labelKey"
          type="button"
          class="example-chip"
          @click="useExample(example.value)"
        >
          <component :is="example.icon" class="size-3" />
          {{ t(example.labelKey) }}
        </button>
      </div>
    </form>

    <div v-if="error" class="mt-5 flex items-start gap-3 rounded-2xl border border-destructive/20 bg-destructive/[0.06] p-4 text-sm text-red-200" role="alert">
      <AlertCircle class="mt-0.5 size-4 shrink-0" />
      <p>{{ error }}</p>
    </div>

    <Transition name="result">
      <div v-if="result" class="mt-5 overflow-hidden rounded-2xl border border-primary/15 bg-[#0b1215]/70">
        <div class="flex flex-col gap-3 border-b border-white/[0.07] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div class="flex items-center gap-3">
            <div class="grid size-10 place-items-center rounded-xl border border-primary/20 bg-primary/[0.08] text-primary">
              <Check class="size-4" />
            </div>
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <Badge>{{ sourceKindLabel }}</Badge>
                <span v-if="result.source.convertedFromBlob" class="text-[10px] font-semibold text-secondary-foreground">{{ t('converter.blobToRaw') }}</span>
              </div>
              <p class="mt-1 text-xs text-muted-foreground">
                {{ result.source.owner }}/{{ result.source.repo }}
                <span v-if="result.source.ref"> · {{ result.source.ref }}</span>
              </p>
            </div>
          </div>
          <div class="flex items-center gap-2 text-[10px] font-semibold text-muted-foreground">
            <ShieldCheck class="size-3.5 text-primary" />
            {{ cacheLabel }}
          </div>
        </div>

        <div class="p-4">
          <p class="text-[10px] font-bold tracking-[0.15em] text-muted-foreground">{{ t('converter.acceleratedUrl') }}</p>
          <div class="mt-2 flex flex-col gap-2 sm:flex-row">
            <code class="min-w-0 flex-1 overflow-x-auto rounded-xl border border-white/[0.07] bg-black/25 px-3.5 py-3 font-mono text-[11px] leading-5 text-foreground/90">
              {{ result.proxyUrl }}
            </code>
            <div class="flex shrink-0 gap-2">
              <Button variant="outline" size="icon" :aria-label="copied ? t('converter.copiedAria') : t('converter.copyAria')" @click="copyProxyUrl">
                <Check v-if="copied" class="text-primary" />
                <Copy v-else />
              </Button>
              <Button
                size="default"
                :disabled="busyPath === result.proxyPath"
                @click="beginDownload(result.proxyPath, result.source.fileName)"
              >
                <LoaderCircle v-if="busyPath === result.proxyPath" class="animate-spin" />
                <Download v-else />
                {{ t('common.download') }}
              </Button>
            </div>
          </div>

          <div class="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[10px] font-medium text-muted-foreground">
            <span>{{ t('converter.browserCache', { duration: secondsLabel(browserCacheSeconds) }) }}</span>
            <span>{{ t('converter.edgeCache', { duration: secondsLabel(edgeCacheSeconds) }) }}</span>
            <span>{{ result.source.fileName }}</span>
          </div>
        </div>
      </div>
    </Transition>

    <p class="mt-4 flex items-start gap-2 text-[11px] leading-5 text-muted-foreground">
      <ShieldCheck class="mt-0.5 size-3.5 shrink-0 text-primary/80" />
      {{ t('converter.note') }}
    </p>

    <DownloadVerificationDialog
      :open="dialogOpen"
      :site-key="siteKey"
      :file-name="pending?.fileName"
      :size="pending?.size"
      :threshold-bytes="pending?.thresholdBytes ?? 52428800"
      :captcha-configured="pending?.captchaConfigured ?? false"
      :verifying="verifying"
      :error="dialogError"
      :reset-signal="resetSignal"
      @verified="submitTurnstileToken"
      @close="closeDialog"
    />
  </div>
</template>

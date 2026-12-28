<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  AlertCircle,
  ArrowUpRight,
  CalendarDays,
  Check,
  Copy,
  Download,
  FileArchive,
  GitBranch,
  Inbox,
  LoaderCircle,
  PackageOpen,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from '@lucide/vue'
import { toast } from 'vue-sonner'
import { normalizeGitHubInput, parseMirrorPath } from '../../../shared/github-source'
import type { ApiErrorBody, ReleaseResponse } from '../../../shared/types'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { copyText } from '@/lib/clipboard'
import { absoluteProxyUrl, formatBytes, formatDate, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useDownloadVerification } from '@/composables/useDownloadVerification'
import DownloadVerificationDialog from './DownloadVerificationDialog.vue'

const props = defineProps<{
  requestId?: number
  requestUrl?: string
}>()

const emit = defineEmits<{
  'open-link': [url: string]
}>()

const input = ref('')
const loading = ref(false)
const error = ref('')
const release = ref<ReleaseResponse['release'] | null>(null)
const cacheStatus = ref('')
const copiedPath = ref('')
let activeController: AbortController | null = null
const { locale, t, te } = useI18n()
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

const ownerRepo = computed(() => (release.value ? `${release.value.owner}/${release.value.repo}` : ''))
const totalAssetBytes = computed(() =>
  release.value ? release.value.assets.reduce((total, asset) => total + asset.size, 0) : 0,
)
const releaseWebUrl = computed(() => {
  if (!release.value) {
    return '#'
  }

  try {
    const url = new URL(release.value.htmlUrl)

    if (url.protocol === 'https:' && url.hostname === 'github.com') {
      return url.href
    }
  } catch {
    // Fall through to a trusted GitHub URL.
  }

  return `https://github.com/${release.value.owner}/${release.value.repo}/releases`
})

function isReleaseResponse(value: unknown): value is ReleaseResponse {
  if (!value || typeof value !== 'object') {
    return false
  }

  const candidate = value as Partial<ReleaseResponse>
  return candidate.ok === true && Boolean(candidate.release) && typeof candidate.release?.tag === 'string'
}

function isApiError(value: unknown): value is ApiErrorBody {
  if (!value || typeof value !== 'object') {
    return false
  }

  const candidate = value as Partial<ApiErrorBody>
  return candidate.ok === false && typeof candidate.error?.message === 'string'
}

async function parseRelease(): Promise<void> {
  const value = input.value.trim()

  if (!value) {
    error.value = t('release.emptyInput')
    return
  }

  try {
    const directSource = normalizeGitHubInput(value)

    if (directSource.proxyable) {
      input.value = directSource.inputUrl
      error.value = ''
      release.value = null
      emit('open-link', directSource.inputUrl)
      return
    }
  } catch {
    // Continue through the Release parser so the API can return a stable error code.
  }

  activeController?.abort()
  const controller = new AbortController()
  activeController = controller
  loading.value = true
  error.value = ''
  release.value = null
  cacheStatus.value = ''

  try {
    const response = await fetch(`/api/release?url=${encodeURIComponent(value)}`, {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      signal: controller.signal,
    })
    const body: unknown = await response.json()

    if (!response.ok) {
      const code = isApiError(body) ? body.error.code : ''
      const errorKey = `errors.${code}`
      throw new Error(code && te(errorKey) ? t(errorKey) : t('errors.release_failed'))
    }

    if (!isReleaseResponse(body)) {
      throw new Error(t('errors.api_json_invalid'))
    }

    release.value = body.release
    cacheStatus.value =
      response.headers.get('CF-Cache-Status') ??
      response.headers.get('X-GH-Proxy-Cache') ??
      ''
  } catch (caught) {
    if (caught instanceof DOMException && caught.name === 'AbortError') {
      return
    }

    error.value =
      caught instanceof TypeError
        ? t('errors.network')
        : caught instanceof Error && caught.message
          ? caught.message
          : t('errors.release_failed')
  } finally {
    if (activeController === controller && !controller.signal.aborted) {
      loading.value = false
    }
  }
}

function safeProxyUrl(path: string): string {
  const isAllowed = parseMirrorPath(path) !== null || path.startsWith('/gh/')
  return isAllowed ? absoluteProxyUrl(path) : '#'
}

async function copyAsset(path: string): Promise<void> {
  try {
    await copyText(safeProxyUrl(path))
    copiedPath.value = path
    toast.success(t('release.toastCopied'))
    window.setTimeout(() => {
      if (copiedPath.value === path) {
        copiedPath.value = ''
      }
    }, 1800)
  } catch (caught) {
    toast.error(t('errors.clipboard'))
  }
}

watch(
  () => props.requestId,
  () => {
    if (props.requestId && props.requestUrl) {
      input.value = props.requestUrl
      void parseRelease()
    }
  },
  { immediate: true, flush: 'post' },
)
</script>

<template>
  <div>
    <form class="space-y-4" @submit.prevent="parseRelease">
      <div class="relative">
        <GitBranch class="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          v-model="input"
          :aria-label="t('release.inputAria')"
          autocomplete="off"
          :placeholder="t('release.placeholder')"
          class="h-14 rounded-2xl pl-11 pr-28 font-mono text-[12px] sm:text-[13px]"
        />
        <Button type="submit" size="sm" class="absolute right-2 top-1/2 z-10 -translate-y-1/2" :disabled="loading">
          <LoaderCircle v-if="loading" class="animate-spin" />
          <Sparkles v-else />
          {{ t('release.submit') }}
        </Button>
      </div>

      <div class="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
        <button
          type="button"
          class="example-chip"
          @click="input = 'https://github.com/voidcatcn/void_gh_speed_up'"
        >
          <GitBranch class="size-3" />
          {{ t('release.examples.current') }}
        </button>
        <button
          type="button"
          class="example-chip"
          @click="input = 'voidcatcn/void_gh_speed_up'"
        >
          <PackageOpen class="size-3" />
          {{ t('release.examples.shorthand') }}
        </button>
        <button
          type="button"
          class="example-chip"
          @click="input = 'https://github.com/voidcatcn/void_gh_speed_up/releases/tag/v1.2.1'"
        >
          <FileArchive class="size-3" />
          {{ t('release.examples.tag') }}
        </button>
      </div>
    </form>

    <div v-if="loading" class="mt-6 space-y-4" aria-live="polite">
      <div class="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5">
        <div class="flex items-center justify-between gap-4">
          <div class="space-y-2">
            <Skeleton class="h-5 w-48" />
            <Skeleton class="h-3 w-28" />
          </div>
          <Skeleton class="h-8 w-20 rounded-full" />
        </div>
        <div class="mt-5 grid gap-3 sm:grid-cols-2">
          <Skeleton class="h-20" />
          <Skeleton class="h-20" />
        </div>
      </div>
      <Skeleton class="h-16" />
      <Skeleton class="h-16" />
    </div>

    <div v-else-if="error" class="mt-6 flex items-start gap-3 rounded-2xl border border-destructive/20 bg-destructive/[0.06] p-4 text-sm text-red-200" role="alert">
      <AlertCircle class="mt-0.5 size-4 shrink-0" />
      <div>
        <p class="font-semibold">{{ t('release.errorTitle') }}</p>
        <p class="mt-1 text-xs leading-5 text-red-200/75">{{ error }}</p>
      </div>
    </div>

    <div v-else-if="release" class="mt-6 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0a1014]/70">
      <div class="relative overflow-hidden border-b border-white/[0.07] p-5 sm:p-6">
        <div class="release-glow" aria-hidden="true" />
        <div class="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <Badge>{{ release.tag }}</Badge>
              <Badge v-if="release.prerelease" variant="warning">{{ t('release.preRelease') }}</Badge>
              <Badge v-if="cacheStatus" variant="success">{{ cacheStatus }}</Badge>
            </div>
            <h3 class="mt-3 text-pretty font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {{ release.name }}
            </h3>
            <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-muted-foreground">
              <span class="inline-flex items-center gap-1.5"><GitBranch class="size-3.5" />{{ ownerRepo }}</span>
              <span class="inline-flex items-center gap-1.5"><CalendarDays class="size-3.5" />{{ formatDate(release.publishedAt, locale) ?? t('release.publishedUnknown') }}</span>
              <span class="inline-flex items-center gap-1.5"><PackageOpen class="size-3.5" />{{ t('release.assets.count', { count: release.assets.length }) }}</span>
            </div>
          </div>
          <a
            :href="releaseWebUrl"
            target="_blank"
            rel="noopener noreferrer"
            :class="cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'shrink-0')"
          >
            {{ t('release.githubRelease') }}
            <ArrowUpRight />
          </a>
        </div>
      </div>

      <div class="p-5 sm:p-6">
        <div class="flex items-center justify-between gap-3">
          <div>
            <p class="text-[10px] font-bold tracking-[0.15em] text-muted-foreground">{{ t('release.sourceArchives.eyebrow') }}</p>
            <p class="mt-1 text-xs text-muted-foreground">{{ t('release.sourceArchives.description') }}</p>
          </div>
          <span class="text-[10px] font-semibold text-muted-foreground">{{ t('release.sourceArchives.count') }}</span>
        </div>

        <div class="mt-3 grid gap-3 sm:grid-cols-2">
          <div
            v-for="archive in [
              { label: 'ZIP Archive', path: release.sourceArchivePaths.zip, icon: FileArchive },
              { label: 'TAR.GZ Archive', path: release.sourceArchivePaths.tarGz, icon: PackageOpen },
            ]"
            :key="archive.label"
            class="asset-card"
          >
            <div class="flex min-w-0 items-center gap-3">
              <div class="grid size-10 shrink-0 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.035] text-primary">
                <component :is="archive.icon" class="size-4" />
              </div>
              <div class="min-w-0">
                <p class="truncate text-xs font-semibold text-foreground">{{ archive.label }}</p>
                <p class="mt-1 text-[10px] text-muted-foreground">{{ t('release.archive.source') }}</p>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <Button variant="ghost" size="icon" class="size-8" :aria-label="t('release.archive.copyAria')" @click="copyAsset(archive.path)">
                <Check v-if="copiedPath === archive.path" class="text-primary" />
                <Copy v-else class="size-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                class="size-8"
                :disabled="busyPath === archive.path"
                :aria-label="t('release.archive.downloadAria')"
                @click="beginDownload(archive.path, archive.label)"
              >
                <LoaderCircle v-if="busyPath === archive.path" class="size-3.5 animate-spin" />
                <Download v-else class="size-3.5" />
              </Button>
            </div>
          </div>
        </div>

        <div class="mt-7 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p class="text-[10px] font-bold tracking-[0.15em] text-muted-foreground">{{ t('release.assets.eyebrow') }}</p>
            <p class="mt-1 text-xs text-muted-foreground">
              {{ t('release.assets.summary', { count: release.assets.length, size: formatBytes(totalAssetBytes) }) }}
            </p>
          </div>
          <a :aria-label="t('release.assets.reparse')" class="inline-flex items-center gap-1.5 text-[10px] font-semibold text-primary hover:underline" href="#" @click.prevent="parseRelease">
            <RefreshCw class="size-3" />
            {{ t('release.assets.reparse') }}
          </a>
        </div>

        <div v-if="release.assets.length" class="mt-3 space-y-2">
          <div v-for="asset in release.assets" :key="asset.name" class="asset-row">
            <div class="flex min-w-0 items-center gap-3">
              <div class="grid size-9 shrink-0 place-items-center rounded-xl border border-white/[0.07] bg-white/[0.025] text-secondary-foreground">
                <PackageOpen class="size-4" />
              </div>
              <div class="min-w-0">
                <p class="truncate text-xs font-semibold text-foreground" :title="asset.name">{{ asset.name }}</p>
                <p class="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground">
                  <span>{{ formatBytes(asset.size) }}</span>
                  <span class="size-0.5 rounded-full bg-muted-foreground/50" />
                  <span>{{ t('release.assets.downloads', { count: formatNumber(asset.downloadCount, locale) }) }}</span>
                </p>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <Button variant="ghost" size="icon" class="size-8" :aria-label="t('release.assets.copyAria')" @click="copyAsset(asset.proxyPath)">
                <Check v-if="copiedPath === asset.proxyPath" class="text-primary" />
                <Copy v-else class="size-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                class="size-8"
                :disabled="busyPath === asset.proxyPath"
                :aria-label="t('release.assets.downloadAria')"
                @click="beginDownload(asset.proxyPath, asset.name)"
              >
                <LoaderCircle v-if="busyPath === asset.proxyPath" class="size-3.5 animate-spin" />
                <Download v-else class="size-3.5" />
              </Button>
            </div>
          </div>
        </div>

        <div v-else class="mt-3 flex flex-col items-center rounded-2xl border border-dashed border-white/[0.09] px-5 py-8 text-center">
          <Inbox class="size-7 text-muted-foreground" />
          <p class="mt-3 text-sm font-semibold text-foreground">{{ t('release.noAssets.title') }}</p>
          <p class="mt-1 text-xs text-muted-foreground">{{ t('release.noAssets.description') }}</p>
        </div>

        <p v-if="release.truncated" class="mt-3 text-[10px] text-amber-200/70">
          {{ t('release.truncated') }}
        </p>
      </div>
    </div>

    <p class="mt-4 flex items-start gap-2 text-[11px] leading-5 text-muted-foreground">
      <ShieldCheck class="mt-0.5 size-3.5 shrink-0 text-primary/80" />
      {{ t('release.note') }}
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

<script setup lang="ts">
import { computed, ref } from 'vue'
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
import type { ApiErrorBody, ReleaseResponse } from '../../../shared/types'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { copyText } from '@/lib/clipboard'
import { absoluteProxyUrl, formatBytes, formatDate, formatNumber, friendlyFetchError } from '@/lib/format'
import { cn } from '@/lib/utils'

const input = ref('')
const loading = ref(false)
const error = ref('')
const release = ref<ReleaseResponse['release'] | null>(null)
const cacheStatus = ref('')
const copiedPath = ref('')
let activeController: AbortController | null = null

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
    error.value = '请输入 GitHub 仓库、Release 页面或 owner/repo。'
    return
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
      throw new Error(isApiError(body) ? body.error.message : 'Release 解析失败。')
    }

    if (!isReleaseResponse(body)) {
      throw new Error('Release API 返回了无法识别的数据。')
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

    error.value = friendlyFetchError(caught)
  } finally {
    if (activeController === controller && !controller.signal.aborted) {
      loading.value = false
    }
  }
}

function safeProxyUrl(path: string): string {
  return path.startsWith('/gh/') ? absoluteProxyUrl(path) : '#'
}

async function copyAsset(path: string): Promise<void> {
  try {
    await copyText(safeProxyUrl(path))
    copiedPath.value = path
    toast.success('下载链接已复制')
    window.setTimeout(() => {
      if (copiedPath.value === path) {
        copiedPath.value = ''
      }
    }, 1800)
  } catch (caught) {
    toast.error(caught instanceof Error ? caught.message : '复制失败')
  }
}
</script>

<template>
  <div>
    <form class="space-y-4" @submit.prevent="parseRelease">
      <div class="relative">
        <GitBranch class="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          v-model="input"
          aria-label="GitHub 仓库或 Release 链接"
          autocomplete="off"
          placeholder="https://github.com/owner/repo 或 owner/repo"
          class="h-14 rounded-2xl pl-11 pr-28 font-mono text-[12px] sm:text-[13px]"
        />
        <Button type="submit" size="sm" class="absolute right-2 top-1/2 z-10 -translate-y-1/2" :disabled="loading">
          <LoaderCircle v-if="loading" class="animate-spin" />
          <Sparkles v-else />
          解析
        </Button>
      </div>

      <div class="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
        <button
          type="button"
          class="example-chip"
          @click="input = 'https://github.com/voidcatcn/void_gh_speed_up'"
        >
          <GitBranch class="size-3" />
          当前仓库
        </button>
        <button
          type="button"
          class="example-chip"
          @click="input = 'owner/repo'"
        >
          <PackageOpen class="size-3" />
          owner/repo
        </button>
        <button
          type="button"
          class="example-chip"
          @click="input = 'https://github.com/owner/repo/releases/tag/v1.0.0'"
        >
          <FileArchive class="size-3" />
          指定 Tag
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
        <p class="font-semibold">没有解析出 Release</p>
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
              <Badge v-if="release.prerelease" variant="warning">PRE-RELEASE</Badge>
              <Badge v-if="cacheStatus" variant="success">{{ cacheStatus }}</Badge>
            </div>
            <h3 class="mt-3 text-pretty font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {{ release.name }}
            </h3>
            <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-muted-foreground">
              <span class="inline-flex items-center gap-1.5"><GitBranch class="size-3.5" />{{ ownerRepo }}</span>
              <span class="inline-flex items-center gap-1.5"><CalendarDays class="size-3.5" />{{ formatDate(release.publishedAt) }}</span>
              <span class="inline-flex items-center gap-1.5"><PackageOpen class="size-3.5" />{{ release.assets.length }} 个资产</span>
            </div>
          </div>
          <a
            :href="releaseWebUrl"
            target="_blank"
            rel="noopener noreferrer"
            :class="cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'shrink-0')"
          >
            GitHub Release
            <ArrowUpRight />
          </a>
        </div>
      </div>

      <div class="p-5 sm:p-6">
        <div class="flex items-center justify-between gap-3">
          <div>
            <p class="text-[10px] font-bold tracking-[0.15em] text-muted-foreground">SOURCE ARCHIVES</p>
            <p class="mt-1 text-xs text-muted-foreground">由 GitHub 按 Release tag 生成的源码归档</p>
          </div>
          <span class="text-[10px] font-semibold text-muted-foreground">2 ITEMS</span>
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
                <p class="mt-1 text-[10px] text-muted-foreground">源码归档 · GitHub</p>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <Button variant="ghost" size="icon" class="size-8" aria-label="复制源码归档链接" @click="copyAsset(archive.path)">
                <Check v-if="copiedPath === archive.path" class="text-primary" />
                <Copy v-else class="size-3.5" />
              </Button>
              <a
                :href="safeProxyUrl(archive.path)"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-white/[0.06] hover:text-foreground"
                aria-label="下载源码归档"
              >
                <Download class="size-3.5" />
              </a>
            </div>
          </div>
        </div>

        <div class="mt-7 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p class="text-[10px] font-bold tracking-[0.15em] text-muted-foreground">RELEASE ASSETS</p>
            <p class="mt-1 text-xs text-muted-foreground">
              {{ release.assets.length }} 个文件 · 共 {{ formatBytes(totalAssetBytes) }}
            </p>
          </div>
          <a aria-label="重新解析" class="inline-flex items-center gap-1.5 text-[10px] font-semibold text-primary hover:underline" href="#" @click.prevent="parseRelease">
            <RefreshCw class="size-3" />
            重新解析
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
                  <span>{{ formatNumber(asset.downloadCount) }} downloads</span>
                </p>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <Button variant="ghost" size="icon" class="size-8" aria-label="复制下载链接" @click="copyAsset(asset.proxyPath)">
                <Check v-if="copiedPath === asset.proxyPath" class="text-primary" />
                <Copy v-else class="size-3.5" />
              </Button>
              <a
                :href="safeProxyUrl(asset.proxyPath)"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-white/[0.06] hover:text-foreground"
                aria-label="下载文件"
              >
                <Download class="size-3.5" />
              </a>
            </div>
          </div>
        </div>

        <div v-else class="mt-3 flex flex-col items-center rounded-2xl border border-dashed border-white/[0.09] px-5 py-8 text-center">
          <Inbox class="size-7 text-muted-foreground" />
          <p class="mt-3 text-sm font-semibold text-foreground">这个 Release 没有二进制资产</p>
          <p class="mt-1 text-xs text-muted-foreground">仍可使用上方源码归档。</p>
        </div>

        <p v-if="release.truncated" class="mt-3 text-[10px] text-amber-200/70">
          资产超过 100 个，列表已按安全上限截断。
        </p>
      </div>
    </div>

    <p class="mt-4 flex items-start gap-2 text-[11px] leading-5 text-muted-foreground">
      <ShieldCheck class="mt-0.5 size-3.5 shrink-0 text-primary/80" />
      Release 解析才使用短暂 Worker API；结果经字段筛选与 Edge 缓存，不会把 GitHub Token 暴露给浏览器。
    </p>
  </div>
</template>

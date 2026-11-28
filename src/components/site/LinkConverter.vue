<script setup lang="ts">
import { computed, ref } from 'vue'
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
  PackageOpen,
  ShieldCheck,
} from '@lucide/vue'
import { toast } from 'vue-sonner'
import {
  buildProxyPath,
  CACHE_POLICY,
  GitHubSourceError,
  normalizeGitHubInput,
  sourceLabel,
} from '../../../shared/github-source'
import type { ResolvedSource } from '../../../shared/types'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { copyText } from '@/lib/clipboard'

interface ConversionResult {
  proxyUrl: string
  source: ResolvedSource
}

const input = ref('')
const result = ref<ConversionResult | null>(null)
const error = ref('')
const copied = ref(false)

const examples = [
  {
    label: '分支源码',
    value: 'https://github.com/voidcatcn/void_gh_speed_up/archive/main.zip',
    icon: FolderGit2,
  },
  {
    label: 'Release 源码',
    value: 'https://github.com/voidcatcn/void_gh_speed_up/archive/v1.0.0.tar.gz',
    icon: FileArchive,
  },
  {
    label: 'Release 文件',
    value: 'https://github.com/voidcatcn/void_gh_speed_up/releases/download/v1.0.0/void-gh-speed-up-v1.0.0.zip',
    icon: PackageOpen,
  },
  {
    label: 'Commit 文件',
    value: 'https://github.com/voidcatcn/void_gh_speed_up/blob/main/README.md',
    icon: GitCommitHorizontal,
  },
  {
    label: 'Gist',
    value: 'https://gist.githubusercontent.com/voidcatcn/73e87450d8d5fbe3a2e638851e83662f/raw/a88efc1ed6010381a3b645db733bce91ebe0703b/index.md',
    icon: FileCode2,
  },
  {
    label: 'API',
    value: 'https://api.github.com/repos/voidcatcn/void_gh_speed_up',
    icon: Braces,
  },
]

const cacheLabel = computed(() => {
  if (!result.value) {
    return ''
  }

  const profile = result.value.source.cacheProfile
  const labels = {
    immutable: 'Commit 级长缓存',
    release: 'Release 稳定缓存',
    mutable: '动态引用短缓存',
    api: 'API 元数据缓存',
  }

  return labels[profile]
})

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
      throw new GitHubSourceError(
        'not_a_download',
        source.kind === 'repository'
          ? '这是仓库主页，请切换到 Release 解析。'
          : '这是 Release 页面，请切换到 Release 解析。',
      )
    }

    input.value = value
    result.value = {
      source,
      proxyUrl: `${window.location.origin}${buildProxyPath(source.inputUrl)}`,
    }
  } catch (caught) {
    result.value = null
    error.value =
      caught instanceof GitHubSourceError
        ? caught.message
        : '链接解析失败，请检查输入是否完整。'
  }
}

function useExample(value: string): void {
  input.value = value
  convert(value)
}

async function copyProxyUrl(): Promise<void> {
  if (!result.value) {
    return
  }

  try {
    await copyText(result.value.proxyUrl)
    copied.value = true
    toast.success('代理链接已复制')
    window.setTimeout(() => {
      copied.value = false
    }, 1800)
  } catch (caught) {
    toast.error(caught instanceof Error ? caught.message : '复制失败')
  }
}

function secondsLabel(seconds: number): string {
  if (seconds >= 86_400) {
    return `${Math.round(seconds / 86_400)} 天`
  }

  return `${Math.round(seconds / 60)} 分钟`
}
</script>

<template>
  <div>
    <form class="space-y-4" @submit.prevent="convert()">
      <div class="relative">
        <Link2 class="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          v-model="input"
          aria-label="GitHub 下载链接"
          autocomplete="off"
          placeholder="https://github.com/owner/repo/releases/download/v1.0.0/file.zip"
          class="h-14 rounded-2xl pl-11 pr-28 font-mono text-[12px] sm:text-[13px]"
        />
        <Button type="submit" size="sm" class="absolute right-2 top-1/2 z-10 -translate-y-1/2">
          转换
          <ArrowUpRight />
        </Button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <span class="mr-1 text-[11px] font-semibold text-muted-foreground">合法示例</span>
        <button
          v-for="example in examples"
          :key="example.label"
          type="button"
          class="example-chip"
          @click="useExample(example.value)"
        >
          <component :is="example.icon" class="size-3" />
          {{ example.label }}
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
                <Badge>{{ sourceLabel(result.source.kind) }}</Badge>
                <span v-if="result.source.convertedFromBlob" class="text-[10px] font-semibold text-secondary-foreground">BLOB → RAW</span>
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
          <p class="text-[10px] font-bold tracking-[0.15em] text-muted-foreground">ACCELERATED URL</p>
          <div class="mt-2 flex flex-col gap-2 sm:flex-row">
            <code class="min-w-0 flex-1 overflow-x-auto rounded-xl border border-white/[0.07] bg-black/25 px-3.5 py-3 font-mono text-[11px] leading-5 text-foreground/90">
              {{ result.proxyUrl }}
            </code>
            <div class="flex shrink-0 gap-2">
              <Button variant="outline" size="icon" :aria-label="copied ? '已复制' : '复制代理链接'" @click="copyProxyUrl">
                <Check v-if="copied" class="text-primary" />
                <Copy v-else />
              </Button>
              <a
                :href="result.proxyUrl"
                target="_blank"
                rel="noopener noreferrer"
                :class="cn(buttonVariants({ variant: 'default', size: 'default' }), 'gap-2')"
              >
                <Download />
                下载
              </a>
            </div>
          </div>

          <div class="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[10px] font-medium text-muted-foreground">
            <span>浏览器缓存 {{ secondsLabel(browserCacheSeconds) }}</span>
            <span>Edge 缓存 {{ secondsLabel(edgeCacheSeconds) }}</span>
            <span>{{ result.source.fileName }}</span>
          </div>
        </div>
      </div>
    </Transition>

    <p class="mt-4 flex items-start gap-2 text-[11px] leading-5 text-muted-foreground">
      <ShieldCheck class="mt-0.5 size-3.5 shrink-0 text-primary/80" />
      转换在浏览器本地完成，不会产生 Worker 请求。下载时才会进入严格白名单代理。
    </p>
  </div>
</template>

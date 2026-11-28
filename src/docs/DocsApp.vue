<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ArrowLeft, ArrowUpRight, BookOpen, Braces, Menu, ShieldCheck, X } from '@lucide/vue'
import { marked } from 'marked'
import apiDocsMarkdown from '../../docs/API.md?raw'
import BrandMark from '@/components/icons/BrandMark.vue'
import { buttonVariants } from '@/components/ui/button'
import { OPENAPI_URL, REPO_URL } from '@/lib/site-links'
import { cn } from '@/lib/utils'

interface TocItem {
  id: string
  text: string
}

const mobileNavOpen = ref(false)

function slugify(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'section'
}

function renderDocumentation(): { html: string; toc: TocItem[] } {
  const parsed = marked.parse(apiDocsMarkdown, {
    async: false,
    gfm: true,
  }) as string
  const document = new DOMParser().parseFromString(parsed, 'text/html')
  const usedIds = new Map<string, number>()
  const toc: TocItem[] = []

  document.querySelector('h1')?.remove()

  for (const heading of document.querySelectorAll<HTMLElement>('h2, h3')) {
    const text = heading.textContent?.trim() ?? ''
    const baseId = slugify(text)
    const count = (usedIds.get(baseId) ?? 0) + 1
    usedIds.set(baseId, count)
    const id = count === 1 ? baseId : `${baseId}-${count}`
    heading.id = id

    if (heading.tagName === 'H2') {
      toc.push({ id, text })
    }
  }

  for (const link of document.querySelectorAll<HTMLAnchorElement>('a')) {
    const href = link.getAttribute('href')

    if (!href) {
      continue
    }

    if (href.endsWith('/public/openapi.json') || href === '../public/openapi.json') {
      link.setAttribute('href', OPENAPI_URL)
      link.setAttribute('target', '_blank')
      link.setAttribute('rel', 'noopener noreferrer')
      continue
    }

    if (/^https?:\/\//.test(href)) {
      link.setAttribute('target', '_blank')
      link.setAttribute('rel', 'noopener noreferrer')
    }
  }

  return { html: document.body.innerHTML, toc }
}

const rendered = renderDocumentation()
const toc = computed(() => rendered.toc)

onMounted(() => {
  if (window.location.hash) {
    try {
      document.querySelector(window.location.hash)?.scrollIntoView()
    } catch {
      // Ignore malformed hash fragments from external links.
    }
  }
})
</script>

<template>
  <div class="docs-shell min-h-screen">
    <header class="sticky top-0 z-50 border-b border-white/[0.07] bg-background/80 backdrop-blur-2xl">
      <div class="mx-auto flex h-[4.5rem] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <a href="/" class="flex min-w-0 items-center gap-3">
          <BrandMark class="size-10 shrink-0" />
          <span class="min-w-0">
            <span class="block truncate font-display text-sm font-bold tracking-[0.15em] text-foreground">VOID / GH</span>
            <span class="mt-1 block truncate text-[10px] font-semibold tracking-[0.16em] text-muted-foreground">API DOCUMENTATION</span>
          </span>
        </a>

        <div class="flex items-center gap-2">
          <a :href="OPENAPI_URL" target="_blank" rel="noopener noreferrer" :class="cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'hidden sm:inline-flex')">
            <Braces />
            OpenAPI 3.1
          </a>
          <a href="/" :class="cn(buttonVariants({ variant: 'default', size: 'sm' }))">
            <ArrowLeft />
            返回首页
          </a>
          <button
            type="button"
            class="inline-flex size-9 items-center justify-center rounded-xl border border-border text-muted-foreground lg:hidden"
            aria-label="打开文档目录"
            :aria-expanded="mobileNavOpen"
            @click="mobileNavOpen = !mobileNavOpen"
          >
            <X v-if="mobileNavOpen" class="size-4" />
            <Menu v-else class="size-4" />
          </button>
        </div>
      </div>

      <div v-if="mobileNavOpen" class="border-t border-white/[0.06] bg-card/95 px-4 py-4 backdrop-blur-xl lg:hidden">
        <nav class="mx-auto grid max-w-7xl gap-1 sm:grid-cols-2" aria-label="文档目录">
          <a
            v-for="item in toc"
            :key="item.id"
            :href="`#${item.id}`"
            class="rounded-lg px-3 py-2 text-xs text-muted-foreground hover:bg-white/[0.05] hover:text-foreground"
            @click="mobileNavOpen = false"
          >
            {{ item.text }}
          </a>
        </nav>
      </div>
    </header>

    <div class="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[16rem_minmax(0,1fr)] lg:px-8 lg:py-14">
      <aside class="hidden lg:block">
        <div class="sticky top-24">
          <div class="flex items-center gap-2">
            <BookOpen class="size-4 text-primary" />
            <p class="text-[10px] font-bold tracking-[0.16em] text-muted-foreground">CONTENTS</p>
          </div>
          <nav class="mt-4 space-y-1 border-l border-white/[0.08] pl-3" aria-label="文档目录">
            <a
              v-for="item in toc"
              :key="item.id"
              :href="`#${item.id}`"
              class="block rounded-r-lg px-3 py-1.5 text-xs leading-5 text-muted-foreground transition hover:bg-white/[0.04] hover:text-primary"
            >
              {{ item.text }}
            </a>
          </nav>

          <div class="mt-7 rounded-2xl border border-primary/15 bg-primary/[0.045] p-4">
            <div class="flex items-center gap-2 text-primary">
              <ShieldCheck class="size-4" />
              <span class="text-[10px] font-bold tracking-[0.12em]">SECURITY FIRST</span>
            </div>
            <p class="mt-2 text-[11px] leading-5 text-muted-foreground">
              本页与 OpenAPI 均由当前站点静态托管，不跳转 GitHub。
            </p>
          </div>

          <a :href="REPO_URL" target="_blank" rel="noopener noreferrer" class="mt-4 inline-flex items-center gap-1 text-[10px] font-semibold text-muted-foreground hover:text-primary">
            源码仓库
            <ArrowUpRight class="size-3" />
          </a>
        </div>
      </aside>

      <main class="min-w-0">
        <section class="docs-hero overflow-hidden rounded-[1.8rem] border border-white/[0.08] p-6 sm:p-8">
          <div class="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/[0.07] px-3 py-1.5 text-[10px] font-bold tracking-[0.14em] text-primary">
            <Braces class="size-3.5" />
            API REFERENCE · v1.0.0
          </div>
          <h1 class="mt-5 font-display text-4xl font-extrabold tracking-[-0.045em] text-foreground sm:text-5xl">
            GitHub 下载加速 API
          </h1>
          <p class="mt-4 max-w-3xl text-sm leading-7 text-muted-foreground sm:text-base">
            下载镜像、Release 解析、链接校验、条件缓存与 Range 下载的完整接口说明。
          </p>
          <div class="mt-6 flex flex-wrap gap-2">
            <a :href="OPENAPI_URL" target="_blank" rel="noopener noreferrer" :class="cn(buttonVariants({ variant: 'default', size: 'sm' }))">
              <Braces />
              OpenAPI 3.1
            </a>
            <a href="#公开下载镜像" :class="cn(buttonVariants({ variant: 'outline', size: 'sm' }))">
              下载接口
              <ArrowUpRight />
            </a>
          </div>
        </section>

        <article class="api-doc-content mt-8" v-html="rendered.html" />

        <footer class="mt-12 flex flex-col gap-2 border-t border-white/[0.07] pt-5 text-[10px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>void_gh_speed_up · API Documentation</span>
          <span>MPL-2.0 · Static-hosted documentation</span>
        </footer>
      </main>
    </div>
  </div>
</template>

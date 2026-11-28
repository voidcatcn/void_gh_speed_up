<script setup lang="ts">
import {
  ArrowDown,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Database,
  Globe2,
  Info,
  Layers3,
  ServerCog,
  ShieldCheck,
  Sparkles,
  TimerReset,
  Zap,
} from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import GithubMark from '@/components/icons/GithubMark.vue'

const layers = [
  {
    number: '01',
    icon: Globe2,
    eyebrow: 'CLIENT CACHE',
    title: '浏览器先命中',
    text: 'immutable 与 stale-while-revalidate 响应头直接复用本地副本，缓存命中不会发起 Worker 请求。',
    metric: '0 Worker request',
    tone: 'mint',
  },
  {
    number: '02',
    icon: Database,
    eyebrow: 'EDGE CACHE',
    title: 'Cloudflare 再接棒',
    text: 'Cache API 以规范化上游 URL 为键，缓存命中时跳过 GitHub 子请求，降低延迟与上游压力。',
    metric: 'GitHub subrequest bypassed',
    tone: 'amber',
  },
  {
    number: '03',
    icon: GithubMark,
    eyebrow: 'UPSTREAM',
    title: '最后才访问 GitHub',
    text: '只在两层缓存都未命中时获取上游；支持 ETag、Last-Modified、Range 与受控重定向。',
    metric: 'Conditional upstream',
    tone: 'sky',
  },
]
</script>

<template>
  <section id="architecture" class="section-shell scroll-mt-24">
    <div class="section-heading">
      <div>
        <div class="section-kicker"><Layers3 class="size-3.5" /> CACHE TOPOLOGY</div>
        <h2 class="section-title">缓存不是一层，是一条退路。</h2>
        <p class="section-copy">
          静态资源永远优先；动态下载逐层命中、逐层回退。性能建立在少做事，而不是做更多事之上。
        </p>
      </div>
      <Badge variant="outline" class="hidden sm:inline-flex">
        <TimerReset class="size-3" />
        CACHE-AWARE BY DESIGN
      </Badge>
    </div>

    <div class="grid gap-4 lg:grid-cols-3">
      <article v-for="layer in layers" :key="layer.number" class="cache-layer-card group">
        <div class="flex items-start justify-between">
          <div :class="['layer-icon', `layer-icon-${layer.tone}`]">
            <component :is="layer.icon" class="size-5" />
          </div>
          <span class="font-display text-[10px] font-bold tracking-[0.2em] text-muted-foreground">{{ layer.number }}</span>
        </div>
        <p class="mt-7 text-[10px] font-bold tracking-[0.17em] text-primary">{{ layer.eyebrow }}</p>
        <h3 class="mt-2 font-display text-xl font-bold tracking-tight text-foreground">{{ layer.title }}</h3>
        <p class="mt-3 text-sm leading-7 text-muted-foreground">{{ layer.text }}</p>
        <div class="mt-auto flex items-center gap-2 pt-7 text-[10px] font-semibold text-foreground/70">
          <CheckCircle2 class="size-3.5 text-primary" />
          {{ layer.metric }}
        </div>
      </article>
    </div>

    <div class="mt-4 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
      <div class="topology-panel">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p class="text-[10px] font-bold tracking-[0.16em] text-muted-foreground">REQUEST PATH</p>
            <p class="mt-1 text-sm font-semibold text-foreground">一次下载请求的完整旅程</p>
          </div>
          <div class="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/[0.06] px-3 py-1.5 text-[10px] font-bold text-emerald-300">
            <span class="status-dot" />
            FAIL CLOSED
          </div>
        </div>

        <div class="mt-7 grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
          <div class="path-node">
            <Globe2 class="size-4 text-primary" />
            <span>Client</span>
            <small>浏览器缓存</small>
          </div>
          <ArrowRight class="mx-auto hidden size-4 text-muted-foreground sm:block" />
          <div class="path-node path-node-emphasis">
            <ServerCog class="size-4 text-secondary-foreground" />
            <span>Worker</span>
            <small>白名单 + Cache API</small>
          </div>
          <ArrowRight class="mx-auto hidden size-4 text-muted-foreground sm:block" />
          <div class="path-node">
            <GithubMark class="size-4 text-sky-300" />
            <span>GitHub</span>
            <small>受控上游</small>
          </div>
        </div>

        <div class="mt-4 grid gap-2 sm:grid-cols-3">
          <div class="path-stat"><span>TLS</span><strong>HTTPS only</strong></div>
          <div class="path-stat"><span>REDIRECT</span><strong>5 hops max</strong></div>
          <div class="path-stat"><span>HOSTS</span><strong>exact match</strong></div>
        </div>
      </div>

      <div class="static-panel">
        <div class="flex items-center justify-between">
          <div class="grid size-11 place-items-center rounded-2xl border border-primary/20 bg-primary/[0.08] text-primary">
            <Boxes class="size-5" />
          </div>
          <Badge>STATIC FIRST</Badge>
        </div>
        <h3 class="mt-5 font-display text-xl font-bold tracking-tight">首页本身不经过 Worker。</h3>
        <p class="mt-3 text-sm leading-7 text-muted-foreground">
          Vue 产物由 Workers Static Assets 直接服务；只有 <code class="inline-code">/api/*</code> 与 <code class="inline-code">/gh/*</code> 才路由到动态逻辑。
        </p>
        <div class="mt-5 flex items-center gap-2 text-[10px] font-semibold text-primary">
          <Zap class="size-3.5" />
          Assets 请求免费且不占用 Worker 调用
        </div>
      </div>
    </div>

    <div class="mt-4 grid gap-4 lg:grid-cols-2">
      <div class="technical-note">
        <Info class="mt-0.5 size-4 shrink-0 text-amber-200" />
        <div>
          <p class="text-sm font-semibold text-foreground">计费边界要说清楚</p>
          <p class="mt-2 text-xs leading-6 text-muted-foreground">
            浏览器缓存命中不会进入 Worker。Cache API 命中仍计入请求；Workers Cache 可跳过 Worker 执行，但官方仍按标准请求计费，且会让 Static Assets 转为计费，因此默认关闭。真正完全免费的是静态 Assets 与浏览器本地缓存命中。
          </p>
        </div>
      </div>
      <div class="technical-note">
        <Sparkles class="mt-0.5 size-4 shrink-0 text-primary" />
        <div>
          <p class="text-sm font-semibold text-foreground">6 路并发，直接吃满平台上限</p>
          <p class="mt-2 text-xs leading-6 text-muted-foreground">
            Cloudflare 对单次 Worker 调用最多允许 6 条并发出站连接。默认把 6 路额度全部交给 Range 下载；HEAD、重定向和所有子请求共享这份额度，不是每片各 6 条。
          </p>
        </div>
      </div>
    </div>

    <div class="mt-10 flex items-center justify-center gap-3 text-[10px] font-bold tracking-[0.16em] text-muted-foreground">
      <span>STATIC ASSETS</span>
      <ArrowRight class="size-3" />
      <span>BROWSER CACHE</span>
      <ArrowRight class="size-3" />
      <span>EDGE CACHE</span>
      <ArrowRight class="size-3" />
      <span>GITHUB</span>
    </div>
    <ArrowDown class="mx-auto mt-3 size-3 text-primary/60" />
  </section>
</template>

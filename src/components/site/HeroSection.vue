<script setup lang="ts">
import {
  ArrowDownToLine,
  ArrowRight,
  Braces,
  Database,
  Globe2,
  ShieldCheck,
  Sparkles,
  Zap,
} from '@lucide/vue'
import { Button } from '@/components/ui/button'
import GithubMark from '@/components/icons/GithubMark.vue'
</script>

<template>
  <section class="relative overflow-hidden pb-20 pt-16 sm:pb-28 sm:pt-24 lg:pb-32 lg:pt-28">
    <div class="hero-grid" aria-hidden="true" />
    <div class="mx-auto grid max-w-7xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-[1.02fr_0.98fr] lg:gap-10 lg:px-8">
      <div class="relative z-10 max-w-2xl">
        <div class="fade-up inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/[0.07] px-3.5 py-1.5 text-[11px] font-bold tracking-[0.14em] text-primary">
          <Sparkles class="size-3.5" />
          CLOUDFLARE EDGE · SECURITY FIRST
        </div>

        <h1 class="fade-up fade-up-delay-1 mt-7 text-balance font-display text-[clamp(2.85rem,7vw,5.5rem)] font-extrabold leading-[0.96] tracking-[-0.055em] text-foreground">
          让 GitHub 下载
          <span class="mt-2 block text-gradient">穿过安静的近路。</span>
        </h1>

        <p class="fade-up fade-up-delay-2 mt-7 max-w-xl text-pretty text-base leading-8 text-muted-foreground sm:text-lg">
          静态优先的 Cloudflare 边缘加速器。只解析合法 GitHub 下载路径，浏览器缓存先命中，Edge Cache 再接棒，GitHub 作为最后的上游。
        </p>

        <div class="fade-up fade-up-delay-3 mt-9 flex flex-col gap-3 sm:flex-row">
          <a href="#workbench" class="button-link-wrap">
            <Button size="lg" class="w-full sm:w-auto">
              开始转换
              <ArrowRight />
            </Button>
          </a>
          <a href="#architecture" class="button-link-wrap">
            <Button variant="outline" size="lg" class="w-full sm:w-auto">
              查看缓存架构
              <ArrowDownToLine />
            </Button>
          </a>
        </div>

        <div class="fade-up fade-up-delay-4 mt-10 grid max-w-xl grid-cols-3 divide-x divide-white/[0.08] rounded-2xl border border-white/[0.07] bg-white/[0.025] py-4 backdrop-blur">
          <div class="px-4">
            <p class="font-display text-xl font-bold text-foreground">6</p>
            <p class="mt-1 text-[10px] font-semibold tracking-[0.08em] text-muted-foreground">并发出站连接</p>
          </div>
          <div class="px-4">
            <p class="font-display text-xl font-bold text-foreground">3</p>
            <p class="mt-1 text-[10px] font-semibold tracking-[0.08em] text-muted-foreground">精确主机白名单</p>
          </div>
          <div class="px-4">
            <p class="font-display text-xl font-bold text-foreground">0</p>
            <p class="mt-1 text-[10px] font-semibold tracking-[0.08em] text-muted-foreground">静态资源 Worker 次数</p>
          </div>
        </div>
      </div>

      <div class="fade-up fade-up-delay-2 relative mx-auto w-full max-w-xl lg:max-w-none">
        <div class="hero-orb hero-orb-one" aria-hidden="true" />
        <div class="hero-orb hero-orb-two" aria-hidden="true" />
        <div class="signal-board relative overflow-hidden rounded-[2rem] border border-white/10 bg-card/75 p-5 shadow-[0_50px_120px_-55px_rgba(0,0,0,1)] backdrop-blur-2xl sm:p-7">
          <div class="noise-layer" aria-hidden="true" />
          <div class="relative flex items-center justify-between">
            <div>
              <p class="text-[10px] font-bold tracking-[0.2em] text-primary">EDGE ROUTE / 01</p>
              <p class="mt-1.5 font-display text-sm font-semibold text-foreground">Void download fabric</p>
            </div>
            <div class="flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/[0.07] px-3 py-1.5 text-[10px] font-bold tracking-wide text-emerald-300">
              <span class="status-dot" />
              ROUTE READY
            </div>
          </div>

          <div class="relative mt-7 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div class="route-node">
              <div class="route-icon"><Globe2 class="size-4" /></div>
              <p class="mt-3 text-xs font-semibold text-foreground">Browser</p>
              <p class="mt-1 text-[10px] text-muted-foreground">HTTP cache</p>
            </div>

            <div class="route-connector" aria-hidden="true">
              <span class="route-packet route-packet-one" />
              <span class="route-packet route-packet-two" />
              <ArrowRight class="size-3.5" />
            </div>

            <div class="route-node route-node-active">
              <div class="route-icon route-icon-active"><Zap class="size-4" /></div>
              <p class="mt-3 text-xs font-semibold text-foreground">Edge</p>
              <p class="mt-1 text-[10px] text-primary/80">Cache API</p>
            </div>
          </div>

          <div class="relative my-6 flex items-center gap-3">
            <div class="h-px flex-1 bg-gradient-to-r from-transparent via-white/15 to-transparent" />
            <div class="relative grid size-20 place-items-center">
              <div class="core-ring core-ring-outer" />
              <div class="core-ring core-ring-inner" />
              <div class="core-center">
                <Braces class="size-6 text-primary" />
              </div>
            </div>
            <div class="h-px flex-1 bg-gradient-to-r from-transparent via-white/15 to-transparent" />
          </div>

          <div class="relative grid grid-cols-3 gap-2">
            <div class="lane-card" style="--lane-delay: 0ms">
              <Database class="size-3.5 text-primary" />
              <span>Edge cache</span>
              <div class="lane-meter"><i /></div>
            </div>
            <div class="lane-card" style="--lane-delay: 160ms">
              <GithubMark class="size-3.5 text-secondary-foreground" />
              <span>GitHub upstream</span>
              <div class="lane-meter lane-meter-amber"><i /></div>
            </div>
            <div class="lane-card" style="--lane-delay: 320ms">
              <ShieldCheck class="size-3.5 text-sky-300" />
              <span>Allowlist</span>
              <div class="lane-meter lane-meter-sky"><i /></div>
            </div>
          </div>

          <div class="relative mt-5 grid grid-cols-2 gap-3">
            <div class="metric-strip">
              <span>CACHE KEY</span>
              <strong>canonical URL</strong>
            </div>
            <div class="metric-strip">
              <span>RANGE LANES</span>
              <strong>6 concurrent</strong>
            </div>
          </div>
        </div>

        <div class="absolute -bottom-5 -left-4 hidden rounded-2xl border border-white/10 bg-[#0c1218]/90 px-4 py-3 shadow-xl backdrop-blur sm:block">
          <p class="text-[9px] font-bold tracking-[0.18em] text-muted-foreground">SECURITY GATE</p>
          <p class="mt-1 flex items-center gap-2 text-xs font-semibold text-foreground">
            <ShieldCheck class="size-3.5 text-primary" />
            无开放代理 · 无凭据透传
          </p>
        </div>
      </div>
    </div>
  </section>
</template>

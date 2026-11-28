<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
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

const { t } = useI18n()

const layers = computed(() => [
  {
    number: '01',
    icon: Globe2,
    eyebrow: t('architecture.layers.client.eyebrow'),
    title: t('architecture.layers.client.title'),
    text: t('architecture.layers.client.text'),
    metric: t('architecture.layers.client.metric'),
    tone: 'mint',
  },
  {
    number: '02',
    icon: Database,
    eyebrow: t('architecture.layers.edge.eyebrow'),
    title: t('architecture.layers.edge.title'),
    text: t('architecture.layers.edge.text'),
    metric: t('architecture.layers.edge.metric'),
    tone: 'amber',
  },
  {
    number: '03',
    icon: GithubMark,
    eyebrow: t('architecture.layers.upstream.eyebrow'),
    title: t('architecture.layers.upstream.title'),
    text: t('architecture.layers.upstream.text'),
    metric: t('architecture.layers.upstream.metric'),
    tone: 'sky',
  },
])
</script>

<template>
  <section id="architecture" class="section-shell scroll-mt-24">
    <div class="section-heading">
      <div>
        <div class="section-kicker"><Layers3 class="size-3.5" /> {{ t('architecture.kicker') }}</div>
        <h2 class="section-title">{{ t('architecture.title') }}</h2>
        <p class="section-copy">
          {{ t('architecture.copy') }}
        </p>
      </div>
      <Badge variant="outline" class="hidden sm:inline-flex">
        <TimerReset class="size-3" />
        {{ t('architecture.badge') }}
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
            <p class="text-[10px] font-bold tracking-[0.16em] text-muted-foreground">{{ t('architecture.requestPath.eyebrow') }}</p>
            <p class="mt-1 text-sm font-semibold text-foreground">{{ t('architecture.requestPath.title') }}</p>
          </div>
          <div class="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/[0.06] px-3 py-1.5 text-[10px] font-bold text-emerald-300">
            <span class="status-dot" />
            {{ t('architecture.requestPath.failClosed') }}
          </div>
        </div>

        <div class="mt-7 grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
          <div class="path-node">
            <Globe2 class="size-4 text-primary" />
            <span>{{ t('architecture.requestPath.client') }}</span>
            <small>{{ t('architecture.requestPath.browserCache') }}</small>
          </div>
          <ArrowRight class="mx-auto hidden size-4 text-muted-foreground sm:block" />
          <div class="path-node path-node-emphasis">
            <ServerCog class="size-4 text-secondary-foreground" />
            <span>{{ t('architecture.requestPath.worker') }}</span>
            <small>{{ t('architecture.requestPath.policy') }}</small>
          </div>
          <ArrowRight class="mx-auto hidden size-4 text-muted-foreground sm:block" />
          <div class="path-node">
            <GithubMark class="size-4 text-sky-300" />
            <span>{{ t('architecture.requestPath.github') }}</span>
            <small>{{ t('architecture.requestPath.controlled') }}</small>
          </div>
        </div>

        <div class="mt-4 grid gap-2 sm:grid-cols-3">
          <div class="path-stat"><span>{{ t('architecture.requestPath.tls') }}</span><strong>{{ t('architecture.requestPath.httpsOnly') }}</strong></div>
          <div class="path-stat"><span>{{ t('architecture.requestPath.redirect') }}</span><strong>{{ t('architecture.requestPath.hops') }}</strong></div>
          <div class="path-stat"><span>{{ t('architecture.requestPath.hosts') }}</span><strong>{{ t('architecture.requestPath.exact') }}</strong></div>
        </div>
      </div>

      <div class="static-panel">
        <div class="flex items-center justify-between">
          <div class="grid size-11 place-items-center rounded-2xl border border-primary/20 bg-primary/[0.08] text-primary">
            <Boxes class="size-5" />
          </div>
          <Badge>{{ t('architecture.static.badge') }}</Badge>
        </div>
        <h3 class="mt-5 font-display text-xl font-bold tracking-tight">{{ t('architecture.static.title') }}</h3>
        <p class="mt-3 text-sm leading-7 text-muted-foreground">
          {{ t('architecture.static.copy') }}
        </p>
        <div class="mt-5 flex items-center gap-2 text-[10px] font-semibold text-primary">
          <Zap class="size-3.5" />
          {{ t('architecture.static.free') }}
        </div>
      </div>
    </div>

    <div class="mt-4 grid gap-4 lg:grid-cols-2">
      <div class="technical-note">
        <Info class="mt-0.5 size-4 shrink-0 text-amber-200" />
        <div>
          <p class="text-sm font-semibold text-foreground">{{ t('architecture.billing.title') }}</p>
          <p class="mt-2 text-xs leading-6 text-muted-foreground">
            {{ t('architecture.billing.text') }}
          </p>
        </div>
      </div>
      <div class="technical-note">
        <Sparkles class="mt-0.5 size-4 shrink-0 text-primary" />
        <div>
          <p class="text-sm font-semibold text-foreground">{{ t('architecture.concurrency.title') }}</p>
          <p class="mt-2 text-xs leading-6 text-muted-foreground">
            {{ t('architecture.concurrency.text') }}
          </p>
        </div>
      </div>
    </div>

    <div class="mt-10 flex items-center justify-center gap-3 text-[10px] font-bold tracking-[0.16em] text-muted-foreground">
      <span>{{ t('architecture.flow.staticAssets') }}</span>
      <ArrowRight class="size-3" />
      <span>{{ t('architecture.flow.browserCache') }}</span>
      <ArrowRight class="size-3" />
      <span>{{ t('architecture.flow.edgeCache') }}</span>
      <ArrowRight class="size-3" />
      <span>{{ t('architecture.flow.github') }}</span>
    </div>
    <ArrowDown class="mx-auto mt-3 size-3 text-primary/60" />
  </section>
</template>

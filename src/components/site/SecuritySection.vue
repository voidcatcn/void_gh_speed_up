<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ArrowUpRight,
  Ban,
  Braces,
  Check,
  Cookie,
  FileArchive,
  FileCode2,
  Fingerprint,
  GitCommitHorizontal,
  KeyRound,
  LockKeyhole,
  PackageOpen,
  ScanSearch,
  ShieldCheck,
  TerminalSquare,
} from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import GithubMark from '@/components/icons/GithubMark.vue'

const repoUrl = 'https://github.com/voidcatcn/void_gh_speed_up'
const { t } = useI18n()

const controls = computed(() => [
  {
    icon: ScanSearch,
    title: t('security.controls.path.title'),
    text: t('security.controls.path.text'),
  },
  {
    icon: Ban,
    title: t('security.controls.method.title'),
    text: t('security.controls.method.text'),
  },
  {
    icon: Cookie,
    title: t('security.controls.credentials.title'),
    text: t('security.controls.credentials.text'),
  },
  {
    icon: Fingerprint,
    title: t('security.controls.redirect.title'),
    text: t('security.controls.redirect.text'),
  },
  {
    icon: LockKeyhole,
    title: t('security.controls.attachment.title'),
    text: t('security.controls.attachment.text'),
  },
  {
    icon: KeyRound,
    title: t('security.controls.token.title'),
    text: t('security.controls.token.text'),
  },
])

const supported = computed(() => [
  { icon: FileArchive, title: t('security.supported.archive'), sample: '/archive/{ref}.zip' },
  { icon: PackageOpen, title: t('security.supported.releaseAsset'), sample: '/releases/download/{tag}/{file}' },
  { icon: GitCommitHorizontal, title: t('security.supported.commit'), sample: '/blob/{ref}/{path}' },
  { icon: FileCode2, title: t('security.supported.gist'), sample: 'gist.githubusercontent.com/voidcatcn/.../raw/...' },
  { icon: Braces, title: t('security.supported.api'), sample: '/repos/{owner}/{repo}' },
])
</script>

<template>
  <section id="security" class="section-shell scroll-mt-24">
    <div class="section-heading">
      <div>
        <div class="section-kicker"><ShieldCheck class="size-3.5" /> {{ t('security.kicker') }}</div>
        <h2 class="section-title">{{ t('security.title') }}</h2>
        <p class="section-copy">
          {{ t('security.copy') }}
        </p>
      </div>
      <Badge variant="success" class="hidden sm:inline-flex">
        <ShieldCheck class="size-3" />
        {{ t('security.badge') }}
      </Badge>
    </div>

    <div class="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
      <div class="security-console overflow-hidden rounded-[1.5rem] border border-white/[0.08] bg-[#080d11]/85">
        <div class="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <div class="flex items-center gap-2">
            <span class="size-2 rounded-full bg-red-400/70" />
            <span class="size-2 rounded-full bg-amber-300/70" />
            <span class="size-2 rounded-full bg-emerald-300/70" />
          </div>
          <span class="font-mono text-[10px] text-muted-foreground">allowlist.ts</span>
        </div>

        <div class="space-y-2 p-5 font-mono text-[11px] leading-6">
          <p class="text-muted-foreground">{{ t('security.console.accepted') }}</p>
          <p><span class="text-sky-300">const</span> <span class="text-foreground">HOSTS</span> = [</p>
          <p class="pl-4"><span class="text-primary">'github.com'</span>,</p>
          <p class="pl-4"><span class="text-primary">'gist.githubusercontent.com'</span>,</p>
          <p class="pl-4"><span class="text-primary">'api.github.com'</span>,</p>
          <p>]</p>
          <p class="pt-2"><span class="text-sky-300">const</span> <span class="text-foreground">METHODS</span> = [<span class="text-primary">'GET'</span>, <span class="text-primary">'HEAD'</span>]</p>
          <p class="pt-2 text-muted-foreground">{{ t('security.console.everythingElse') }}</p>
          <p><span class="text-red-300">throw</span> new <span class="text-secondary-foreground">SecurityError</span>()</p>
        </div>

        <div class="border-t border-white/[0.07] p-5">
          <div class="flex items-center gap-2 text-[10px] font-bold tracking-[0.14em] text-primary">
            <TerminalSquare class="size-3.5" />
            {{ t('security.publicExamples') }}
          </div>
          <div class="mt-4 space-y-2">
            <div v-for="item in supported" :key="item.title" class="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <component :is="item.icon" class="size-3.5 shrink-0 text-primary/80" />
              <span class="w-20 shrink-0 text-[10px] font-semibold text-foreground">{{ item.title }}</span>
              <code class="min-w-0 truncate text-[10px] text-muted-foreground">{{ item.sample }}</code>
            </div>
          </div>
        </div>
      </div>

      <div class="grid gap-3 sm:grid-cols-2">
        <article v-for="control in controls" :key="control.title" class="security-card">
          <div class="grid size-9 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-primary">
            <component :is="control.icon" class="size-4" />
          </div>
          <h3 class="mt-4 text-sm font-semibold text-foreground">{{ control.title }}</h3>
          <p class="mt-2 text-xs leading-6 text-muted-foreground">{{ control.text }}</p>
        </article>
      </div>
    </div>

    <div class="mt-4 grid gap-4 lg:grid-cols-[1fr_auto]">
      <div class="flex items-start gap-3 rounded-2xl border border-primary/15 bg-primary/[0.045] p-5">
        <ShieldCheck class="mt-0.5 size-5 shrink-0 text-primary" />
        <div>
          <p class="text-sm font-semibold text-foreground">{{ t('security.waf.title') }}</p>
          <p class="mt-2 max-w-3xl text-xs leading-6 text-muted-foreground">
            {{ t('security.waf.text') }}
          </p>
        </div>
      </div>
      <a
        :href="repoUrl"
        target="_blank"
        rel="noopener noreferrer"
        :class="cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'justify-center')"
      >
        <GithubMark />
        {{ t('security.review') }}
        <ArrowUpRight />
      </a>
    </div>

    <div class="mt-8 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
      <div class="security-proof"><Check class="size-3.5 text-primary" />{{ t('security.proof.https') }}</div>
      <div class="security-proof"><Check class="size-3.5 text-primary" />{{ t('security.proof.noOpenProxy') }}</div>
      <div class="security-proof"><Check class="size-3.5 text-primary" />{{ t('security.proof.noCredentials') }}</div>
      <div class="security-proof"><Check class="size-3.5 text-primary" />{{ t('security.proof.noInline') }}</div>
    </div>
  </section>
</template>

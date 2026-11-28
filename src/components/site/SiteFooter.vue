<script setup lang="ts">
import { ArrowUpRight, BookOpen, Heart, ShieldCheck, Zap } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import GithubMark from '@/components/icons/GithubMark.vue'
import BrandMark from '@/components/icons/BrandMark.vue'
import { API_DOCS_URL, OPENAPI_URL, REPO_URL } from '@/lib/site-links'

const year = new Date().getFullYear()
const { t } = useI18n()
</script>

<template>
  <footer class="border-t border-white/[0.07] bg-[#070b0f]/60">
    <div class="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div class="grid gap-10 md:grid-cols-[1.3fr_0.7fr_0.7fr]">
        <div>
          <a href="/" class="flex items-center gap-3" :aria-label="t('footer.homeAria')">
            <BrandMark class="size-10" />
            <span>
              <span class="block font-display text-sm font-bold tracking-[0.16em] text-foreground">VOID / GH</span>
              <span class="mt-1 block text-[10px] font-semibold tracking-[0.18em] text-muted-foreground">EDGE ACCELERATOR</span>
            </span>
          </a>
          <p class="mt-5 max-w-sm text-xs leading-6 text-muted-foreground">
            {{ t('footer.tagline') }}
          </p>
          <div class="mt-5 flex flex-wrap gap-2">
            <span class="footer-chip"><ShieldCheck class="size-3" />{{ t('footer.chips.strict') }}</span>
            <span class="footer-chip"><Zap class="size-3" />{{ t('footer.chips.edge') }}</span>
          </div>
        </div>

        <div>
          <p class="text-[10px] font-bold tracking-[0.16em] text-muted-foreground">{{ t('footer.navigate') }}</p>
          <nav class="mt-4 flex flex-col items-start gap-3 text-xs text-foreground/70">
            <a href="#workbench" class="footer-link">{{ t('footer.workbench') }}</a>
            <a href="#architecture" class="footer-link">{{ t('footer.architecture') }}</a>
            <a href="#security" class="footer-link">{{ t('footer.security') }}</a>
          </nav>
        </div>

        <div>
          <p class="text-[10px] font-bold tracking-[0.16em] text-muted-foreground">{{ t('footer.project') }}</p>
          <nav class="mt-4 flex flex-col items-start gap-3 text-xs text-foreground/70">
            <a :href="REPO_URL" target="_blank" rel="noopener noreferrer" class="footer-link">
              <GithubMark class="size-3.5" />{{ t('footer.githubRepo') }}<ArrowUpRight class="size-3" />
            </a>
            <a :href="API_DOCS_URL" target="_blank" rel="noopener noreferrer" class="footer-link">
              <BookOpen class="size-3.5" />{{ t('common.apiDocs') }}<ArrowUpRight class="size-3" />
            </a>
            <a :href="OPENAPI_URL" target="_blank" rel="noopener noreferrer" class="footer-link">
              {{ t('footer.openapi') }}<ArrowUpRight class="size-3" />
            </a>
            <a :href="`${REPO_URL}#readme`" target="_blank" rel="noopener noreferrer" class="footer-link">
              {{ t('footer.deployDocs') }}<ArrowUpRight class="size-3" />
            </a>
            <a :href="`${REPO_URL}/blob/main/LICENSE`" target="_blank" rel="noopener noreferrer" class="footer-link">
              {{ t('footer.license') }}<ArrowUpRight class="size-3" />
            </a>
          </nav>
        </div>
      </div>

      <div class="mt-10 flex flex-col gap-3 border-t border-white/[0.06] pt-6 text-[10px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>© {{ year }} void_gh_speed_up · {{ t('footer.copyright') }}</p>
        <p class="inline-flex items-center gap-1.5">
          {{ t('footer.builtWith') }}
          <Heart class="size-3 text-secondary-foreground" />
        </p>
      </div>
    </div>
  </footer>
</template>

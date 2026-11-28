<script setup lang="ts">
import { ArrowUpRight } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import GithubMark from '@/components/icons/GithubMark.vue'
import BrandMark from '@/components/icons/BrandMark.vue'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { API_DOCS_URL, REPO_URL } from '@/lib/site-links'
import LanguageSwitcher from './LanguageSwitcher.vue'

const { t } = useI18n()
</script>

<template>
  <header class="sticky top-0 z-50 border-b border-white/[0.06] bg-background/70 backdrop-blur-2xl">
    <div class="mx-auto flex h-[4.5rem] max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
      <a href="/" class="group flex items-center gap-3" :aria-label="t('header.home')">
        <BrandMark class="size-10 transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105" />
        <span class="flex flex-col">
          <span class="font-display text-[15px] font-bold tracking-[0.16em] text-foreground">VOID / GH</span>
          <span class="text-[10px] font-semibold tracking-[0.2em] text-muted-foreground">EDGE ACCELERATOR</span>
        </span>
      </a>

      <nav class="hidden items-center gap-1 rounded-full border border-border bg-card/40 p-1 lg:flex" :aria-label="t('header.mainNav')">
        <a class="nav-link" href="#workbench">{{ t('header.workbench') }}</a>
        <a class="nav-link" href="#architecture">{{ t('header.architecture') }}</a>
        <a class="nav-link" href="#security">{{ t('header.security') }}</a>
        <a class="nav-link" :href="API_DOCS_URL" target="_blank" rel="noopener noreferrer">{{ t('common.apiDocs') }}</a>
      </nav>

      <div class="flex items-center gap-2">
        <LanguageSwitcher />
        <a
          :href="REPO_URL"
          target="_blank"
          rel="noopener noreferrer"
          :class="cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'hidden sm:inline-flex')"
        >
          <GithubMark />
          <span>{{ t('header.repo') }}</span>
          <ArrowUpRight class="opacity-60" />
        </a>
        <a
          :href="REPO_URL"
          target="_blank"
          rel="noopener noreferrer"
          :class="cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'size-9 sm:hidden')"
          :aria-label="t('header.openRepo')"
        >
          <GithubMark />
        </a>
      </div>
    </div>
  </header>
</template>

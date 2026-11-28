<script setup lang="ts">
import { ArrowUpRight } from '@lucide/vue'
import GithubMark from '@/components/icons/GithubMark.vue'
import BrandMark from '@/components/icons/BrandMark.vue'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const repoUrl = 'https://github.com/voidcatcn/void_gh_speed_up'
</script>

<template>
  <header class="sticky top-0 z-50 border-b border-white/[0.06] bg-background/70 backdrop-blur-2xl">
    <div class="mx-auto flex h-[4.5rem] max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
      <a href="/" class="group flex items-center gap-3" aria-label="Void GH Speed Up 首页">
        <BrandMark class="size-10 transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105" />
        <span class="flex flex-col">
          <span class="font-display text-[15px] font-bold tracking-[0.16em] text-foreground">VOID / GH</span>
          <span class="text-[10px] font-semibold tracking-[0.2em] text-muted-foreground">EDGE ACCELERATOR</span>
        </span>
      </a>

      <nav class="hidden items-center gap-1 rounded-full border border-border bg-card/40 p-1 md:flex" aria-label="主导航">
        <a class="nav-link" href="#workbench">工作台</a>
        <a class="nav-link" href="#architecture">缓存架构</a>
        <a class="nav-link" href="#security">安全边界</a>
      </nav>

      <a
        :href="repoUrl"
        target="_blank"
        rel="noopener noreferrer"
        :class="cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'hidden sm:inline-flex')"
      >
        <GithubMark />
        <span>源码仓库</span>
        <ArrowUpRight class="opacity-60" />
      </a>
      <a
        :href="repoUrl"
        target="_blank"
        rel="noopener noreferrer"
        :class="cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'size-9 sm:hidden')"
        aria-label="打开源码仓库"
      >
        <GithubMark />
      </a>
    </div>
  </header>
</template>

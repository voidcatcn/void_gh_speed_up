<script setup lang="ts">
import { cn } from '@/lib/utils'
</script>

<template>
  <div :class="cn('rounded-[1.4rem] border border-border bg-card text-card-foreground shadow-[0_24px_80px_-48px_rgba(0,0,0,0.9)] backdrop-blur-xl')">
    <slot />
  </div>
</template>

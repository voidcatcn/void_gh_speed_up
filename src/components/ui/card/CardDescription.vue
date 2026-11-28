<script setup lang="ts">
import { cn } from '@/lib/utils'
</script>

<template>
  <p :class="cn('text-sm leading-relaxed text-muted-foreground')">
    <slot />
  </p>
</template>

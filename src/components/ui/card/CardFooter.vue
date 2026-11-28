<script setup lang="ts">
import { cn } from '@/lib/utils'
</script>

<template>
  <div :class="cn('flex items-center px-5 pb-5 sm:px-6 sm:pb-6')">
    <slot />
  </div>
</template>

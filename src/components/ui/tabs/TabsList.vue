<script setup lang="ts">
import { TabsList, type TabsListProps } from 'reka-ui'
import { cn } from '@/lib/utils'

const props = defineProps<TabsListProps>()
</script>

<template>
  <TabsList
    v-bind="props"
    :class="cn('inline-flex h-11 items-center justify-center rounded-2xl border border-border bg-background/50 p-1 text-muted-foreground backdrop-blur')"
  >
    <slot />
  </TabsList>
</template>

<script setup lang="ts">
import { TabsContent, type TabsContentProps } from 'reka-ui'
import { cn } from '@/lib/utils'

const props = defineProps<TabsContentProps>()
</script>

<template>
  <TabsContent
    v-bind="props"
    :class="cn('mt-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')"
  >
    <slot />
  </TabsContent>
</template>

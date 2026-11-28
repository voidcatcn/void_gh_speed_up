<script setup lang="ts">
import { computed, useAttrs } from 'vue'
import { cn } from '@/lib/utils'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  modelValue?: string
  type?: string
  placeholder?: string
  autocomplete?: string
  spellcheck?: boolean
  ariaLabel?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const attrs = useAttrs()
const restAttrs = computed(() => {
  const { class: _className, ...rest } = attrs
  return rest
})
</script>

<template>
  <input
    :value="props.modelValue"
    :type="props.type ?? 'text'"
    :placeholder="props.placeholder"
    :autocomplete="props.autocomplete"
    :spellcheck="props.spellcheck ?? false"
    :aria-label="props.ariaLabel"
    :class="cn('relative z-0 flex h-12 w-full rounded-2xl border border-input bg-background/70 px-4 py-2 text-sm text-foreground shadow-inner shadow-black/10 outline-none transition placeholder:text-muted-foreground/70 focus:border-primary/60 focus:ring-4 focus:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50', attrs.class as string)"
    v-bind="restAttrs"
    @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
  />
</template>

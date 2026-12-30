<script setup lang="ts">
// The coloured box under a Takeout card that lists what each run did. Ported from the result blocks of
// upstream's takeout-{calendar,contacts,drive}-card.tsx.
defineProps<{ tone: 'success' | 'partial' | 'failed' }>()
const COLORS = { success: 'success', partial: 'warning', failed: 'error' } as const
</script>

<template>
  <UAlert :color="COLORS[tone]" variant="subtle" :ui="{ description: 'space-y-3' }">
    <template #description>
      <slot />
    </template>
  </UAlert>
</template>

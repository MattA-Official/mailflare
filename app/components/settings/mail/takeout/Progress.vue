<script setup lang="ts">
// The progress line of a Takeout card: what is being read, a count and a bar.
defineProps<{ label: string, count: string, percent: number }>()
</script>

<template>
  <div class="space-y-1 text-xs text-muted">
    <div class="flex justify-between gap-4">
      <span class="truncate">{{ label }}</span>
      <span class="shrink-0">{{ count }}</span>
    </div>
    <UProgress :model-value="percent" size="xs" :aria-label="label" :aria-valuetext="count" />
  </div>
</template>

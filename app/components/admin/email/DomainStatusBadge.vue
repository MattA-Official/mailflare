<script setup lang="ts">
// The pass/fail mark of a domain's setup, sized like the label beside it; `circle` is the larger mark of a
// section's header. Ported from upstream's src/app/(admin)/domains/status-row.tsx (StatusBadge): neutral marks
// an optional setting, so it is grey rather than amber.
defineProps<{ ok: boolean, tone?: 'red' | 'neutral', circle?: boolean }>()
</script>

<template>
  <span v-if="ok && circle" class="flex size-5 shrink-0 items-center justify-center rounded-full bg-success text-inverted">
    <UIcon name="i-lucide-check" class="size-3.5" />
  </span>
  <UIcon v-else-if="ok" name="i-lucide-check" class="size-4 shrink-0 text-success" />
  <UIcon v-else name="i-lucide-triangle-alert" class="shrink-0" :class="[circle ? 'size-5' : 'size-4', tone === 'neutral' ? 'text-dimmed' : 'text-warning']" />
</template>

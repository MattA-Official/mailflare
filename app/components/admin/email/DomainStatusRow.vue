<script setup lang="ts">
// A status line of a domain's setup: mark and label left, value and action right. Rows in one list are
// divided by a line. Ported from upstream's src/app/(admin)/domains/status-row.tsx (StatusRow).
defineProps<{ ok: boolean, title: string, hint?: string, hintTone?: 'warning', tone?: 'red' | 'neutral' }>()
</script>

<template>
  <li class="flex list-none flex-wrap items-center justify-between gap-3 py-2 text-sm">
    <span class="flex min-w-0 items-start gap-3">
      <span class="flex size-5 shrink-0 items-center justify-center">
        <slot name="badge"><AdminEmailDomainStatusBadge :ok="ok" :tone="tone" /></slot>
      </span>
      <span class="min-w-0">
        <span class="flex items-center gap-1 font-medium text-highlighted">{{ title }}<slot name="info" /></span>
        <span v-if="hint" class="block text-xs" :class="hintTone === 'warning' ? 'text-warning' : 'text-muted'">{{ hint }}</span>
      </span>
    </span>
    <span class="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 text-right text-muted">
      <slot />
      <slot name="action" />
    </span>
    <slot name="note" />
  </li>
</template>

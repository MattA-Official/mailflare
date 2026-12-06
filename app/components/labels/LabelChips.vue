<script setup lang="ts">
// Label names in their colour, before a subject. Long names truncate. Ported from
// legacy/src/components/labels/label-chips.tsx.
import type { LabelChip } from '#lib/labels/types'

defineProps<{ labels?: LabelChip[] }>()
</script>

<template>
  <span v-if="labels?.length" class="inline-flex min-w-0 shrink-0 items-center gap-1 align-middle">
    <span
      v-for="label in labels"
      :key="label.id"
      :title="label.name"
      class="message-label-chip inline-block max-w-32 truncate rounded px-1.5 text-xs font-medium leading-5"
      :style="{ '--label-color': label.color }"
    >{{ label.name }}</span>
  </span>
</template>

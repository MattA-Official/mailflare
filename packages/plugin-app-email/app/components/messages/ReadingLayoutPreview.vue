<script setup lang="ts">
// A thumbnail of a reading layout: rows of the list, the reader beside it, or the reader below it.
// Stands in for upstream's design-system Preview.
import type { ReadingLayout } from '~/composables/messages/useReadingLayout'

defineProps<{ layout: ReadingLayout, current: boolean }>()
</script>

<template>
  <span aria-hidden="true" class="flex h-12 w-18 overflow-hidden rounded-lg border-2 bg-default p-1" :class="[current ? 'border-primary' : 'border-default', layout === 'split' ? 'flex-col gap-1' : 'gap-1']">
    <span class="flex flex-col gap-0.5" :class="layout === 'columns' ? 'w-5' : layout === 'split' ? 'h-4' : 'flex-1'">
      <span v-for="row in (layout === 'split' ? 2 : 4)" :key="row" class="h-1.5 rounded-sm bg-accented" />
    </span>
    <span v-if="layout !== 'rows'" class="flex-1 rounded-sm bg-elevated ring-1 ring-default" />
  </span>
</template>

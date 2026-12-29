<script setup lang="ts">
// Date in a table cell: the time today, else the day; hovering shows the full date and time. Ported from
// upstream's TableDate (src/design-system/patterns/table.tsx).
import { formatTableDate, formatUserDate } from '#lib/time/utils'

defineProps<{ value: Date | string | null | undefined }>()
</script>

<template>
  <template v-if="!value">
    -
  </template>
  <UTooltip v-else :text="formatUserDate(value, { dateStyle: 'full', timeStyle: 'medium' })">
    <time :datetime="new Date(value).toISOString()">{{ formatTableDate(value) }}</time>
  </UTooltip>
</template>

<script setup lang="ts">
// Daily DMARC results as stacked bars. Ported from upstream's DmarcChart.tsx, drawn with UChart.
import type { DmarcSeriesDay } from '~/types/admin/email/deliverability'
import { chartMax } from '~/utils/admin/email/deliverability-dmarc'

const props = defineProps<{ series: DmarcSeriesDay[] }>()
const { t } = useLanguage()
const rows = computed(() => props.series.map(day => ({ ...day, day: day.day.slice(5) })))
const categories = computed(() => [
  { key: 'pass' as const, label: t('dmarc.legend.pass'), color: 'var(--ui-success)' },
  { key: 'failDelivered' as const, label: t('dmarc.legend.failDelivered'), color: 'var(--ui-warning)' },
  { key: 'quarantined' as const, label: t('dmarc.legend.quarantined'), color: 'color-mix(in oklab, var(--ui-error) 60%, var(--ui-warning))' },
  { key: 'rejected' as const, label: t('dmarc.legend.rejected'), color: 'var(--ui-error)' },
])
</script>

<template>
  <UCard>
    <h3 class="text-base font-semibold text-highlighted">
      {{ t('dmarc.chart.title') }}
    </h3>
    <p v-if="chartMax(series) === 0" class="mt-4 text-sm text-muted">
      {{ t('dmarc.chart.empty') }}
    </p>
    <UChart
      v-else
      type="bar"
      stacked
      :data="rows"
      index="day"
      :categories="categories"
      :height="200"
      :aria-label="t('dmarc.chart.label')"
      class="mt-5"
    />
  </UCard>
</template>

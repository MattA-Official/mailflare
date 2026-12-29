<script setup lang="ts">
// Sent, bounced and spam complaint totals with a bar per day. Ported from upstream's SendingSection.tsx.
import type { DmarcRange, SendingStats } from '~/types/admin/email/deliverability'
import { percent } from '~/utils/admin/email/deliverability-dmarc'
import { apiErrorMessage } from '~/utils/auth-client'
import { fetchSending, isOlderServer } from '~/utils/admin/email/deliverability'

const props = defineProps<{ domainId: string, days: DmarcRange, tracking: boolean }>()
const { t } = useLanguage()

const stats = ref<SendingStats | null>(null)
const error = ref<string | null>(null)

watch(() => [props.domainId, props.days, props.tracking] as const, async ([domainId, days], _old, onCleanup) => {
  let active = true
  onCleanup(() => {
    active = false
  })
  try {
    const loaded = await fetchSending(domainId, days)
    if (!active) return
    stats.value = loaded
    error.value = null
  } catch (cause) {
    if (active) error.value = isOlderServer(cause) ? t('deliverability.simple.update') : apiErrorMessage(cause, t('deliverability.loadFailed'))
  }
}, { immediate: true })

const series = computed(() => stats.value?.series ?? [])
const sum = (key: 'sent' | 'bounced' | 'complained') => series.value.reduce((total, day) => total + day[key], 0)
const sent = computed(() => sum('sent'))
const metrics = computed(() => [
  { id: 'sent' as const, value: sent.value, share: false },
  { id: 'bounced' as const, value: sum('bounced'), share: true },
  { id: 'complained' as const, value: sum('complained'), share: true },
])
// Delivered and bounced stack up to what was sent that day.
const rows = computed(() => series.value.map(day => ({ day: day.day.slice(5), delivered: Math.max(0, day.sent - day.bounced), bounced: day.bounced })))
const categories = computed(() => [
  { key: 'delivered' as const, label: t('deliverability.simple.sending.sent'), color: 'primary' },
  { key: 'bounced' as const, label: t('deliverability.simple.sending.bounced'), color: 'var(--ui-error)' },
])
</script>

<template>
  <section class="space-y-3">
    <h2 class="text-base font-semibold text-highlighted">
      {{ t('deliverability.simple.sending.title') }}
    </h2>
    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />
    <USkeleton v-if="!stats && !error" class="h-48 w-full rounded-lg" />
    <template v-if="stats">
      <dl class="grid grid-cols-3 gap-3">
        <UCard v-for="metric in metrics" :key="metric.id">
          <dt class="text-sm text-muted">
            {{ t(`deliverability.simple.sending.${metric.id}`) }}
          </dt>
          <dd class="text-2xl font-medium text-highlighted">
            {{ metric.share && !stats.tracking ? '–' : metric.value.toLocaleString() }}
          </dd>
          <dd v-if="metric.share && stats.tracking && sent > 0" class="text-xs text-muted">
            {{ percent(metric.value, sent) }}%
          </dd>
        </UCard>
      </dl>
      <UCard>
        <UChart
          type="bar"
          stacked
          :data="rows"
          index="day"
          :categories="categories"
          :height="160"
          :aria-label="t('deliverability.simple.sending.chart', { sent, bounced: sum('bounced') })"
        />
      </UCard>
      <p class="text-xs text-muted">
        {{ t('deliverability.simple.sending.note') }}
      </p>
    </template>
  </section>
</template>

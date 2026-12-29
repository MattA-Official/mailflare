<script setup lang="ts">
// Delivery graph (two thirds) beside the newest events (one third).
// Ported from upstream app-email's src/pages/(admin)/webhooks/activity.tsx; the graph is UChart.
import { ACTIVITY_SERIES, DELIVERY_STATUS_LABELS, bucketByDay, fetchActivity, formatTimestamp } from '~/utils/admin/email/webhooks'

const { t } = useLanguage()
const { data: activity, refresh } = useAsyncData('admin-webhook-activity', fetchActivity)
const timer = setInterval(() => void refresh(), 15_000)
onBeforeUnmount(() => clearInterval(timer))

const days = computed(() => (activity.value ? bucketByDay(activity.value.points, activity.value.days) : []))
const categories = computed(() => ACTIVITY_SERIES.map(series => ({ key: series.key, label: t(series.labelKey), color: series.color })))
const seriesColor = (status: string) => ACTIVITY_SERIES.find(item => item.statuses.includes(status as never))?.color ?? 'var(--ui-border-accented)'
</script>

<template>
  <!-- A Mailflare without this endpoint shows the page without the graph. -->
  <div v-if="activity" class="grid gap-4 lg:grid-cols-3">
    <UCard class="lg:col-span-2">
      <h2 class="text-base font-semibold text-highlighted">
        {{ t('webhooks.activityTitle') }}
      </h2>
      <UChart
        type="bar"
        stacked
        :data="days"
        index="label"
        :categories="categories"
        :height="200"
        :aria-label="t('webhooks.activityTitle')"
        class="mt-4"
      />
    </UCard>
    <UCard class="min-w-0">
      <h2 class="text-base font-semibold text-highlighted">
        {{ t('webhooks.recentTitle') }}
      </h2>
      <p v-if="!activity.recent.length" class="mt-3 text-sm text-muted">
        {{ t('webhooks.noDeliveries') }}
      </p>
      <ul v-else class="mt-2 divide-y divide-default">
        <li v-for="event in activity.recent.slice(0, 4)" :key="event.id" class="flex items-start gap-2.5 py-2" :title="formatTimestamp(event.createdAt)">
          <span aria-hidden="true" class="mt-1.5 size-2 shrink-0 rounded-full" :style="{ background: seriesColor(event.status) }" />
          <div class="min-w-0 flex-1">
            <div class="flex items-baseline justify-between gap-2">
              <span class="truncate text-sm font-medium text-highlighted">{{ event.eventType }}</span>
              <span class="shrink-0 text-xs text-muted">{{ DELIVERY_STATUS_LABELS[event.status] ? t(DELIVERY_STATUS_LABELS[event.status]) : event.status }}</span>
            </div>
            <span class="block truncate text-xs text-muted">{{ event.target }}</span>
          </div>
        </li>
      </ul>
      <div v-if="activity.list && activity.recent.length" class="mt-2 flex justify-end">
        <UButton color="neutral" variant="link" trailing-icon="i-lucide-arrow-right" to="/webhooks/events" :label="t('webhooks.viewAll')" />
      </div>
    </UCard>
  </div>
</template>

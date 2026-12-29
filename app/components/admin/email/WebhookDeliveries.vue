<script setup lang="ts">
// Deliveries of one webhook, or with `all`, the newest across webhooks (optionally filtered to one).
// A row opens its details. Ported from upstream app-email's src/pages/(admin)/webhooks/deliveries.tsx.
import type { TableColumn, TableRow } from '@nuxt/ui'
import type { WebhookDelivery } from '~/types/admin/email/webhooks'
import { DELIVERY_STATUS_COLORS, DELIVERY_STATUS_LABELS, fetchDeliveries, fetchEvents, formatDuration, formatShortTime, formatTimestamp, isRetryable, retryDelivery } from '~/utils/admin/email/webhooks'
import { errorMessage } from '~/utils/admin/email/domains'

const props = defineProps<{ webhookId: string | null, all?: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const { t } = useLanguage()
const toast = useToast()
const { data: deliveries, status, error: loadError, refresh } = useAsyncData(
  () => `webhook-deliveries-${props.webhookId ?? 'all'}-${props.all ? 'events' : 'one'}`,
  () => (props.all || !props.webhookId ? fetchEvents(props.webhookId) : fetchDeliveries(props.webhookId)),
  { watch: [() => props.webhookId] },
)

// Retries land asynchronously from the queue, so keep the table fresh while it is open.
const timer = setInterval(() => void refresh(), 15_000)
onBeforeUnmount(() => clearInterval(timer))

const statusText = (delivery: WebhookDelivery) => (DELIVERY_STATUS_LABELS[delivery.status] ? t(DELIVERY_STATUS_LABELS[delivery.status]) : delivery.status)

const retrying = ref(false)
const columns = computed<TableColumn<WebhookDelivery>[]>(() => [
  { id: 'event', header: t('webhooks.col.event') },
  { id: 'status', header: t('webhooks.col.status') },
  { id: 'attempts', header: t('webhooks.col.attempts') },
  { id: 'lastAttempt', header: t('webhooks.col.lastAttempt'), cell: ({ row }) => formatShortTime(row.original.lastAttemptAt), meta: { class: { td: 'whitespace-nowrap text-muted' } } },
  { id: 'nextRetry', header: t('webhooks.col.nextRetry'), cell: ({ row }) => formatShortTime(row.original.nextRetryAt), meta: { class: { td: 'whitespace-nowrap text-muted' } } },
  { id: 'retry', header: () => h('span', { class: 'sr-only' }, t('common.actions')) },
])

async function retry(delivery: WebhookDelivery) {
  retrying.value = true
  try {
    await retryDelivery(delivery.webhookId ?? props.webhookId ?? '', delivery.id)
  } catch (error) {
    toast.add({ title: errorMessage(error, t('domains.requestFailed')), color: 'error' })
  } finally {
    retrying.value = false
  }
  await refresh()
  emit('changed')
}

function details(delivery: WebhookDelivery): { label: string, value: string, error?: boolean, pre?: boolean }[] {
  return [
    { label: t('webhooks.col.event'), value: delivery.eventType },
    ...(delivery.target ? [{ label: t('webhooks.endpointUrl'), value: delivery.target }] : []),
    { label: t('webhooks.col.status'), value: statusText(delivery) },
    { label: t('webhooks.col.response'), value: delivery.responseStatus === null ? '—' : String(delivery.responseStatus) },
    { label: t('webhooks.col.responseTime'), value: formatDuration(delivery.durationMs) },
    ...(delivery.error ? [{ label: t('webhooks.col.error'), value: delivery.error, error: true }] : []),
    { label: t('webhooks.col.attempts'), value: `${delivery.attempts} / ${Math.max(delivery.maxAttempts, delivery.attempts)}` },
    { label: t('webhooks.col.created'), value: formatTimestamp(delivery.createdAt) },
    { label: t('webhooks.col.lastAttempt'), value: formatTimestamp(delivery.lastAttemptAt) },
    { label: t('webhooks.col.nextRetry'), value: formatTimestamp(delivery.nextRetryAt) },
    ...(delivery.payload ? [{ label: t('webhooks.col.payload'), value: delivery.payload, pre: true }] : []),
  ]
}

function onSelect(_event: Event, row: TableRow<WebhookDelivery>) {
  row.toggleExpanded()
}
</script>

<template>
  <p v-if="loadError && !deliveries" role="alert" class="text-sm text-error">
    {{ errorMessage(loadError, t('domains.requestFailed')) }}
  </p>
  <p v-else-if="status === 'pending' && !deliveries" class="text-sm text-muted">
    {{ t('webhooks.loadingDeliveries') }}
  </p>
  <p v-else-if="!deliveries?.length" class="text-sm text-muted">
    {{ t('webhooks.noDeliveries') }}
  </p>
  <UTable
    v-else
    :data="deliveries"
    :columns="columns"
    :caption="t('webhooks.stat.deliveries')"
    :ui="{ base: 'w-full min-w-[720px]', th: 'py-2', td: 'py-2 align-top text-default', tr: 'group cursor-pointer data-[expanded=true]:bg-elevated/50' }"
    @select="onSelect"
  >
    <template #event-cell="{ row }">
      <button type="button" class="text-start" :aria-expanded="row.getIsExpanded()" @click.stop="row.toggleExpanded()">
        {{ row.original.eventType }}
      </button>
    </template>
    <template #status-cell="{ row }">
      <span class="whitespace-nowrap">
        <UBadge :color="DELIVERY_STATUS_COLORS[row.original.status] ?? 'neutral'" variant="soft" :label="`${row.original.responseStatus === null ? '' : `${row.original.responseStatus} - `}${statusText(row.original)}`" />
        <span v-if="row.original.durationMs !== null" class="ml-2 text-xs text-muted">{{ formatDuration(row.original.durationMs) }}</span>
      </span>
    </template>
    <!-- Manual retries can push attempts past the configured max, so never show "3 / 2". -->
    <template #attempts-cell="{ row }">
      {{ row.original.attempts }} / {{ Math.max(row.original.maxAttempts, row.original.attempts) }}
    </template>
    <template #retry-cell="{ row }">
      <div v-if="isRetryable(row.original)" class="-my-2 flex justify-end pointer-fine:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100" @click.stop>
        <UTooltip :text="t('webhooks.retry')">
          <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-rotate-cw" :disabled="retrying" :aria-label="`${t('webhooks.retry')} ${row.original.eventType}`" @click="retry(row.original)" />
        </UTooltip>
      </div>
    </template>
    <template #expanded="{ row }">
      <dl class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
        <template v-for="item in details(row.original)" :key="item.label">
          <dt class="text-muted">
            {{ item.label }}
          </dt>
          <dd class="min-w-0 break-words" :class="item.error ? 'text-error' : 'text-default'">
            <pre v-if="item.pre" class="max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">{{ item.value }}</pre>
            <template v-else>
              {{ item.value }}
            </template>
          </dd>
        </template>
      </dl>
    </template>
  </UTable>
</template>

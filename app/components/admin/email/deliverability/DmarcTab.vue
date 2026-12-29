<script setup lang="ts">
// DMARC reports: on/off with a preview of the record, alert mails, open alerts, the chart and tables.
// Ported from upstream's DmarcTab.tsx and DmarcTables.tsx.
import type { DmarcOverview, DmarcRange, DmarcReporter, DmarcSource, DmarcStats } from '~/types/admin/email/deliverability'
import { errorKey, percent } from '~/utils/admin/email/deliverability-dmarc'
import { acknowledgeAlert, errorCode, fetchDmarc, fetchOverview, formatEventDate, putReports } from '~/utils/admin/email/deliverability'

const props = defineProps<{ domainId: string, days: DmarcRange }>()
const { t } = useLanguage()

const overview = ref<DmarcOverview | null>(null)
const stats = ref<DmarcStats | null>(null)
const error = ref<string | null>(null)
const dialog = ref<'on' | 'off' | null>(null)

const describe = (cause: unknown, fallback: string) => {
  const key = errorKey(errorCode(cause))
  return key ? t(key) : fallback
}

async function loadOverview() {
  try {
    overview.value = await fetchOverview(props.domainId)
  } catch (cause) {
    error.value = describe(cause, t('dmarc.loadFailed'))
  }
}
onMounted(loadOverview)

watch(() => props.days, async (days, _old, onCleanup) => {
  let active = true
  onCleanup(() => {
    active = false
  })
  try {
    const loaded = await fetchDmarc(props.domainId, days)
    if (active) stats.value = loaded
  } catch (cause) {
    if (active) error.value = describe(cause, t('dmarc.loadFailed'))
  }
}, { immediate: true })

async function toggleAlertEmail(alertEmail: boolean | 'indeterminate') {
  error.value = null
  try {
    await putReports(props.domainId, { alertEmail: alertEmail === true })
    await loadOverview()
  } catch (cause) {
    error.value = describe(cause, t('dmarc.alertEmail.failed'))
  }
}

async function acknowledge(alertId: string) {
  error.value = null
  try {
    await acknowledgeAlert(props.domainId, alertId)
    await loadOverview()
  } catch {
    error.value = t('dmarc.alert.acknowledgeFailed')
  }
}

const dnsLabel = computed(() => {
  const dns = overview.value?.dns
  if (!dns || 'error' in dns) return t('dmarc.dns.unknown')
  return dns.hasAddress ? t('dmarc.dns.present') : t('dmarc.dns.missing')
})

const sourceColumns = computed(() => [
  { key: 'ip', label: t('dmarc.col.ip'), mono: true, cell: (row: DmarcSource) => row.sourceIp },
  { key: 'host', label: t('dmarc.col.host'), hidden: true, cell: (row: DmarcSource) => row.sourceHost ?? '' },
  { key: 'reporters', label: t('dmarc.col.reporters'), right: true, hidden: true, cell: (row: DmarcSource) => row.reporters },
  { key: 'messages', label: t('dmarc.col.messages'), right: true, cell: (row: DmarcSource) => row.messages.toLocaleString() },
  { key: 'passRate', label: t('dmarc.col.passRate'), right: true, cell: (row: DmarcSource) => `${percent(row.passMessages, row.messages)}%` },
  { key: 'dkimRate', label: t('dmarc.col.dkimRate'), right: true, hidden: true, cell: (row: DmarcSource) => `${percent(row.dkimMessages, row.messages)}%` },
  { key: 'spfRate', label: t('dmarc.col.spfRate'), right: true, hidden: true, cell: (row: DmarcSource) => `${percent(row.spfMessages, row.messages)}%` },
  { key: 'worst', label: t('dmarc.col.worst'), cell: (row: DmarcSource) => t(`dmarc.worst.${row.worstDisposition}`) },
])
const reporterColumns = computed(() => [
  { key: 'reporter', label: t('dmarc.col.reporter'), cell: (row: DmarcReporter) => row.reporterOrg },
  { key: 'reports', label: t('dmarc.col.reports'), right: true, cell: (row: DmarcReporter) => row.reports },
  { key: 'messages', label: t('dmarc.col.messages'), right: true, cell: (row: DmarcReporter) => row.messages.toLocaleString() },
  { key: 'passRate', label: t('dmarc.col.passRate'), right: true, cell: (row: DmarcReporter) => `${percent(row.passMessages, row.messages)}%` },
])

function done() {
  dialog.value = null
  void loadOverview()
}
</script>

<template>
  <div class="space-y-6">
    <p class="text-sm text-muted">
      {{ t('dmarc.description') }}
    </p>
    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />
    <UCard v-if="overview">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm font-semibold text-highlighted">
          {{ t(overview.enabled ? 'dmarc.status.on' : 'dmarc.status.off') }}
        </p>
        <UButton
          :color="overview.enabled ? 'neutral' : 'primary'"
          :variant="overview.enabled ? 'outline' : 'solid'"
          size="sm"
          :label="t(overview.enabled ? 'dmarc.turnOff' : 'dmarc.turnOn')"
          @click="dialog = overview.enabled ? 'off' : 'on'"
        />
      </div>
      <dl class="mt-4 grid gap-3 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-6">
        <dt class="text-muted">
          {{ t('dmarc.address') }}
        </dt>
        <dd class="break-all font-mono text-xs">
          {{ overview.address }}
        </dd>
        <dt class="text-muted">
          {{ t('dmarc.lastReport') }}
        </dt>
        <dd>{{ overview.lastReportAt ? formatEventDate(overview.lastReportAt) : t('dmarc.lastReport.none') }}</dd>
        <dt class="text-muted">
          {{ t('dmarc.dns.label') }}
        </dt>
        <dd>{{ dnsLabel }}</dd>
      </dl>
      <UCheckbox class="mt-4" :model-value="overview.alertEmail" :label="t('dmarc.alertEmail')" @update:model-value="toggleAlertEmail" />
    </UCard>
    <UAlert v-if="overview?.alerts.length" color="warning" variant="subtle" icon="i-lucide-triangle-alert" :title="t('dmarc.alerts.title')">
      <template #description>
        <ul class="mt-2 space-y-3">
          <li v-for="alert in overview.alerts" :key="alert.id" class="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div class="space-y-1 text-sm">
              <p class="font-medium">
                {{ t(`dmarc.alert.${alert.kind}`) }} <span class="font-normal">({{ t('dmarc.alert.day', { day: alert.day }) }})</span>
              </p>
              <ul v-if="alert.detail.sources?.length" class="font-mono text-xs">
                <li v-for="(source, index) in alert.detail.sources" :key="`${source.reporter ?? ''}|${source.sourceIp}|${index}`">
                  {{ t('dmarc.alert.source', { ip: source.sourceIp, failed: source.failed, messages: source.messages }) }}
                </li>
              </ul>
              <p v-if="(alert.detail.total ?? 0) > (alert.detail.sources?.length ?? 0)" class="text-xs">
                {{ t('dmarc.alert.more', { count: (alert.detail.total ?? 0) - (alert.detail.sources?.length ?? 0) }) }}
              </p>
            </div>
            <UButton color="neutral" variant="outline" size="sm" :label="t('dmarc.alert.acknowledge')" @click="acknowledge(alert.id)" />
          </li>
        </ul>
      </template>
    </UAlert>
    <p v-if="!stats && !error" role="status" class="text-sm text-muted">
      {{ t('deliverability.loading') }}
    </p>
    <p v-if="stats && stats.unverifiedReports > 0" role="status" class="text-sm text-warning">
      {{ t('dmarc.unverified.note', { count: stats.unverifiedReports }) }}
    </p>
    <div v-if="stats" :aria-busy="stats.days !== days" class="space-y-6">
      <AdminEmailDeliverabilityDmarcChart :series="stats.series" />
      <AdminEmailDeliverabilityReportTable :title="t('dmarc.sources.title')" :rows="stats.sources" :columns="sourceColumns" :empty="t('dmarc.sources.empty')" />
      <AdminEmailDeliverabilityReportTable :title="t('dmarc.reporters.title')" :rows="stats.reporters" :columns="reporterColumns" :empty="t('dmarc.reporters.empty')" />
      <AdminEmailDeliverabilityRecentReports :reports="stats.recentReports" />
    </div>
    <AdminEmailDeliverabilityDmarcPreviewModal v-if="dialog" :domain-id="domainId" :enable="dialog === 'on'" @close="dialog = null" @done="done" />
  </div>
</template>

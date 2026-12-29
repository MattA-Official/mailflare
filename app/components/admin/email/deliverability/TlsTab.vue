<script setup lang="ts">
// TLS reports (TLS-RPT): on/off and what sending servers saw. Ported from upstream's TlsTab.tsx.
import type { DmarcRange, TlsOverview, TlsStats } from '~/types/admin/email/deliverability'
import { policyKey, tlsErrorKey } from '~/utils/admin/email/deliverability-mta-sts'
import { errorCode, fetchTls, putTlsRpt } from '~/utils/admin/email/deliverability'

type DayRow = TlsStats['series'][number]
type FailureRow = TlsStats['failureTypes'][number]
type PolicyRow = TlsStats['policies'][number]
type ReporterRow = TlsStats['reporters'][number]

const props = defineProps<{ domainId: string, days: DmarcRange }>()
const { t } = useLanguage()

const data = ref<TlsOverview | null>(null)
const error = ref<string | null>(null)
const busy = ref(false)
const manual = ref<{ before: string | null, after: string | null, address: string } | null>(null)

const describe = (cause: unknown, fallback: string) => {
  const key = tlsErrorKey(errorCode(cause))
  return key ? t(key) : fallback
}

watch(() => props.days, async (days, _old, onCleanup) => {
  let active = true
  onCleanup(() => {
    active = false
  })
  try {
    const loaded = await fetchTls(props.domainId, days)
    if (active) data.value = loaded
  } catch (cause) {
    if (active) error.value = describe(cause, t('tls.loadFailed'))
  }
}, { immediate: true })

async function toggle(enabled: boolean) {
  busy.value = true
  error.value = null
  manual.value = null
  try {
    const { plan } = await putTlsRpt(props.domainId, enabled)
    if (plan.manual && plan.changed) manual.value = { before: plan.before, after: plan.after, address: plan.address }
    data.value = await fetchTls(props.domainId, props.days)
  } catch (cause) {
    error.value = describe(cause, t('tls.failed'))
  } finally {
    busy.value = false
  }
}

const dnsLabel = computed(() => {
  const dns = data.value?.dns
  if (!dns || 'error' in dns) return t('tls.dns.unknown')
  return dns.hasAddress ? t('tls.dns.present') : t('tls.dns.missing')
})
const recordName = computed(() => `_smtp._tls.${data.value?.address.split('@')[1] ?? ''}`)
const stats = computed(() => data.value?.stats)
const dayRows = computed(() => (stats.value ? stats.value.series.filter(row => row.success + row.failure > 0).reverse() : []))

const success = computed(() => t('tls.col.success'))
const failure = computed(() => t('tls.col.failure'))
const dayColumns = computed(() => [
  { key: 'day', label: t('dmarc.col.day'), cell: (row: DayRow) => row.day },
  { key: 'success', label: success.value, right: true, cell: (row: DayRow) => row.success.toLocaleString() },
  { key: 'failure', label: failure.value, right: true, cell: (row: DayRow) => row.failure.toLocaleString() },
])
const failureColumns = computed(() => [
  { key: 'reason', label: t('tls.col.reason'), mono: true, cell: (row: FailureRow) => row.resultType },
  { key: 'failure', label: failure.value, right: true, cell: (row: FailureRow) => row.failure.toLocaleString() },
])
const policyColumns = computed(() => [
  { key: 'policy', label: t('tls.col.policy'), cell: (row: PolicyRow) => {
    const key = policyKey(row.policyType)
    return key ? t(key) : row.policyType
  } },
  { key: 'mx', label: t('tls.col.mx'), cell: (row: PolicyRow) => row.mxHost ?? '' },
  { key: 'success', label: success.value, right: true, cell: (row: PolicyRow) => row.success.toLocaleString() },
  { key: 'failure', label: failure.value, right: true, cell: (row: PolicyRow) => row.failure.toLocaleString() },
])
const reporterColumns = computed(() => [
  { key: 'reporter', label: t('dmarc.col.reporter'), cell: (row: ReporterRow) => row.reporterOrg },
  { key: 'success', label: success.value, right: true, cell: (row: ReporterRow) => row.success.toLocaleString() },
  { key: 'failure', label: failure.value, right: true, cell: (row: ReporterRow) => row.failure.toLocaleString() },
])
</script>

<template>
  <div class="space-y-6">
    <p class="text-sm text-muted">
      {{ t('tls.description') }}
    </p>
    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />
    <UCard v-if="data">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm font-semibold text-highlighted">
          {{ t(data.enabled ? 'tls.status.on' : 'tls.status.off') }}
        </p>
        <UButton
          :color="data.enabled ? 'neutral' : 'primary'"
          :variant="data.enabled ? 'outline' : 'solid'"
          size="sm"
          :disabled="busy || (!data.enabled && !data.reportsEnabled)"
          :label="t(data.enabled ? 'tls.turnOff' : 'tls.turnOn')"
          @click="toggle(!data.enabled)"
        />
      </div>
      <p v-if="!data.enabled && !data.reportsEnabled" class="mt-1 text-xs text-muted">
        {{ t('tls.needsDmarc') }}
      </p>
      <dl class="mt-4 grid gap-3 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-6">
        <dt class="text-muted">
          {{ t('dmarc.address') }}
        </dt>
        <dd class="break-all font-mono text-xs">
          {{ data.address }}
        </dd>
        <dt class="text-muted">
          {{ t('dmarc.dns.label') }}
        </dt>
        <dd>{{ dnsLabel }}</dd>
      </dl>
      <p v-if="manual" role="status" class="mt-4 break-all rounded-md bg-elevated p-3 text-xs">
        {{ manual.after !== null ? t('tls.manual.set', { name: recordName, value: manual.after }) : t('tls.manual.unset', { name: recordName, address: manual.address }) }}
      </p>
    </UCard>
    <p v-if="!data && !error" role="status" class="text-sm text-muted">
      {{ t('deliverability.loading') }}
    </p>
    <p v-if="stats && stats.unverifiedReports > 0" role="status" class="text-sm text-warning">
      {{ t('tls.unverified.note', { count: stats.unverifiedReports }) }}
    </p>
    <div v-if="stats" :aria-busy="stats.days !== days" class="space-y-6">
      <AdminEmailDeliverabilityReportTable :title="t('tls.daily.title')" :rows="dayRows" :columns="dayColumns" :empty="t('tls.daily.empty')" />
      <AdminEmailDeliverabilityReportTable :title="t('tls.failures.title')" :rows="stats.failureTypes" :columns="failureColumns" :empty="t('tls.failures.empty')" />
      <AdminEmailDeliverabilityReportTable :title="t('tls.policies.title')" :rows="stats.policies" :columns="policyColumns" :empty="t('tls.daily.empty')" />
      <AdminEmailDeliverabilityReportTable :title="t('tls.reporters.title')" :rows="stats.reporters" :columns="reporterColumns" :empty="t('dmarc.reporters.empty')" />
      <AdminEmailDeliverabilityRecentReports :reports="stats.recentReports" />
    </div>
  </div>
</template>

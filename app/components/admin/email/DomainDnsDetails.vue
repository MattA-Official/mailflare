<script setup lang="ts">
// A domain's setup: receiving, sending, then its DNS records, each a section with a status header.
// Ported from upstream's src/app/(admin)/domains/DomainDnsDetails.tsx. The fork runs on Cloudflare only, so
// records can be written whenever the domain's zone is on Cloudflare.
import type { DnsAuthRecord, DnsTableRecord, Domain, DomainDnsView, ReceivingProvider, SendingProvider } from '~/types/admin/email/domains'
import { auditTableRecords, domainSetupRecords, mergeDnsRecords, toDnsTableRecord } from '~/utils/admin/email/dns-records'

const props = defineProps<{
  domain: Domain
  dns: DomainDnsView
  sendingBusy?: boolean
  sendingMessage?: string | null
  receivingBusy?: boolean
  receivingMessage?: string | null
  setupRecord?: DnsAuthRecord | null
  setupMessage?: string | null
  rechecking?: boolean
  /** Creates one record; resolves false when it failed, so Set up all stops there. */
  setup: (record: DnsAuthRecord) => Promise<boolean>
}>()
const emit = defineEmits<{ sendingChange: [SendingProvider], receivingChange: [ReceivingProvider], dnsChanged: [], recheck: [] }>()
const { t } = useLanguage()

const manual = computed(() => props.domain.zoneId === 'manual' && !props.domain.dnsSkipped)
// Nothing can create records for these, so list them instead of offering a setup button.
const byHand = computed(() => props.domain.zoneId === 'manual')
const setupRecords = computed(() => domainSetupRecords(props.domain))
const manualRecords = computed(() => (byHand.value
  ? props.dns.routing.missing.filter(record => (record.type === 'MX' ? setupRecords.value.includes('mx') : !record.content?.startsWith('v=spf1') || setupRecords.value.includes('spf')))
  : []))

const sendingOk = computed(() => props.dns.sendingSubdomain ? props.dns.sendingEnabled : manual.value && props.domain.sendingEnabled)
const sendingLabel = computed(() => {
  const subdomain = props.dns.sendingSubdomain
  if (subdomain) return t('domains.sendingFor', { name: subdomain.name, state: props.dns.sendingEnabled ? t('domains.enabled') : t('domains.disabled') })
  if (manual.value) return props.domain.sendingEnabled ? t('domains.sendingConfigured') : t('domains.sendingNotConfigured')
  return t('domains.sendingNotSet')
})
// A manual zone has no routing records to read, so the published MX decides.
const routingOk = computed(() => (byHand.value
  ? props.dns.audit?.mx.status === 'ok'
  : props.dns.routing.missing.length === 0 && (props.dns.routing.records.length > 0 || props.domain.routingEnabled)))
const routingLabel = computed(() => {
  if (byHand.value) {
    const status = props.dns.audit?.mx.status
    return t(status === 'ok' ? 'dns.found' : status === 'missing' ? 'dns.missing' : 'dns.notVerified')
  }
  if (routingOk.value) return t('domains.routingConfigured')
  if (props.dns.routing.missing.length > 0) return t('domains.recordsMissing', { count: props.dns.routing.missing.length })
  return t('domains.noRoutingRecords')
})
// DKIM belongs to Cloudflare's sending subdomain, which only a managed zone has.
const needsDkim = computed(() => props.domain.sendingProvider === 'cloudflare' && !byHand.value)
const audited = computed<DnsAuthRecord[]>(() => (needsDkim.value ? [...setupRecords.value, 'dkim'] : setupRecords.value))
const missing = computed(() => {
  const audit = props.dns.audit
  return audit ? audited.value.filter(record => audit[record].status !== 'ok' && !audit[record].inZone) : []
})

const settingUpAll = ref(false)
async function setUpAll() {
  settingUpAll.value = true
  try {
    // One at a time, stopping at a failure so its message stays on screen.
    for (const record of missing.value) if (!(await props.setup(record))) break
  } finally {
    settingUpAll.value = false
  }
}
const automatic = computed(() => (byHand.value ? undefined : { missing: missing.value.length, busy: settingUpAll.value || !!props.setupRecord, run: () => void setUpAll() }))

const tableRecords = computed<DnsTableRecord[]>(() => {
  const audit = props.dns.audit
  const expected = [...manualRecords.value, ...props.dns.routing.missing, ...props.dns.routing.records, ...props.dns.sending]
  const auditRows = audit
    ? audited.value.flatMap((record) => {
        const item = audit[record]
        const setup = item.status === 'ok' || item.inZone || byHand.value
          ? undefined
          : {
              label: props.setupRecord === record ? t('domains.settingUp') : t('domains.setup'),
              title: t('domains.createRecord', { label: item.label }),
              busy: props.setupRecord === record,
              run: () => void props.setup(record),
            }
        return auditTableRecords(item, expected, props.domain.hostname).map(row => ({ ...row, setup }))
      })
    : []
  return mergeDnsRecords([...auditRows, ...manualRecords.value.map(toDnsTableRecord)], props.domain.hostname)
})
</script>

<template>
  <div class="space-y-3">
    <div v-if="(byHand && dns.audit) || setupMessage" class="rounded-2xl bg-elevated/60 px-5 py-4 text-sm">
      <p v-if="byHand && dns.audit" class="text-muted">
        {{ t('domains.manualDnsNote') }}
      </p>
      <p v-if="setupMessage" role="alert" class="text-error">
        {{ setupMessage }}
      </p>
    </div>

    <AdminEmailDomainReceivingSetup :domain="domain" :busy="receivingBusy" :message="receivingMessage" :cloudflare-ok="routingOk" @change="provider => emit('receivingChange', provider)">
      <AdminEmailDomainCloudflareReceiving :domain-id="domain.id" :routing-ok="routingOk" :routing-label="routingLabel" :manual="byHand" @changed="emit('dnsChanged')" />
    </AdminEmailDomainReceivingSetup>

    <AdminEmailDomainSendingSetup :domain="domain" :busy="sendingBusy" :message="sendingMessage" :cloudflare-ok="!!sendingOk && (!needsDkim || dns.audit?.dkim.status === 'ok')" @change="provider => emit('sendingChange', provider)">
      <span>{{ sendingLabel }}</span>
    </AdminEmailDomainSendingSetup>

    <AdminEmailDomainDnsRecordsSection
      v-if="tableRecords.length > 0"
      :key="domain.id"
      :records="tableRecords"
      :hostname="domain.hostname"
      :storage-key="`${domain.id}:records`"
      :automatic="automatic"
      :recheck="{ busy: !!rechecking, run: () => emit('recheck') }"
    />

    <AppPluginSlot v-if="domain.sendingProvider !== 'none'" plugin="email-tracking" name="domains-detail" :domain="domain" />
  </div>
</template>

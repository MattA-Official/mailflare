<script setup lang="ts">
// One domain's setup: receiving, sending and the DNS records, with Recheck DNS in the top bar.
// Ported from upstream's src/app/(admin)/domains/[domain]/page.tsx; the DNS loading and provider
// changes are upstream's use-domain-dns hook.
import type { DnsAuthRecord, Domain, DomainDnsView, DomainsResponse, ReceivingProvider, SendingProvider, SetupResponse } from '~/types/admin/email/domains'
import { errorMessage, withMxReplacement } from '~/utils/admin/email/domains'
import { useAdminConfirm } from '~/utils/admin/email/confirm'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', requireMailbox: true } })

const { t } = useLanguage()
const route = useRoute()
const { confirmMxReplacement } = useAdminConfirm()
const hostname = computed(() => decodeURIComponent(String(route.params.domain)))

// The same list the Domains page loads, so going back and forth reads it once.
const { data, status, refresh } = useAsyncData('admin-domains', () => api<DomainsResponse>('/api/domains?includeDns=true'))
const domain = computed<Domain | undefined>(() => data.value?.domains.find(item => item.hostname === hostname.value))

const view = ref<{ domain: Domain, dns: DomainDnsView } | null>(null)
const dnsError = ref<string | null>(null)
const rechecking = ref(false)
const toasts = useToast()
const setupRecord = ref<DnsAuthRecord | null>(null)
const setupMessage = ref<string | null>(null)
const sendingBusy = ref(false)
const sendingMessage = ref<string | null>(null)
const receivingBusy = ref(false)
const receivingMessage = ref<string | null>(null)

async function loadDns() {
  const id = domain.value?.id
  if (!id) return
  const json = await api<{ domain?: Domain, dns?: DomainDnsView }>(`/api/domains/${id}/dns`)
  if (!json.domain || !json.dns) throw new Error(t('domains.dnsLoadFailed'))
  view.value = { domain: json.domain, dns: json.dns }
  setupMessage.value = null
  return json.dns
}

watch(() => domain.value?.id, async (id) => {
  view.value = null
  dnsError.value = null
  if (!id) return
  try {
    await loadDns()
  } catch (error) {
    dnsError.value = errorMessage(error, t('domains.dnsLoadFailed'))
  }
}, { immediate: true })

function refreshDns() {
  void loadDns().catch(() => undefined)
  void refresh()
}

async function changeSendingProvider(provider: SendingProvider) {
  const id = domain.value?.id
  if (!id) return
  sendingBusy.value = true
  sendingMessage.value = null
  try {
    // Cloudflare sending refuses while another service's MX records exist.
    const json = await withMxReplacement(
      replaceMx => api<SetupResponse>(`/api/domains/${id}/sending`, { method: 'PUT', body: { provider, replaceMx } }),
      confirmMxReplacement,
    )
    if (json?.warning) sendingMessage.value = json.warning
    await loadDns()
    void refresh()
  } catch (error) {
    sendingMessage.value = errorMessage(error, t('domains.sendingChangeFailed'))
  } finally {
    sendingBusy.value = false
  }
}

async function changeReceivingProvider(provider: ReceivingProvider) {
  const id = domain.value?.id
  if (!id) return
  receivingBusy.value = true
  receivingMessage.value = null
  try {
    await api(`/api/domains/${id}/receiving`, { method: 'PUT', body: { provider } })
    await loadDns()
    void refresh()
  } catch (error) {
    receivingMessage.value = errorMessage(error, t('domains.receivingChangeFailed'))
  } finally {
    receivingBusy.value = false
  }
}

async function setupDns(record: DnsAuthRecord): Promise<boolean> {
  const id = domain.value?.id
  if (!id) return false
  setupRecord.value = record
  setupMessage.value = null
  try {
    const json = await withMxReplacement(
      replaceMx => api<SetupResponse>(`/api/domains/${id}/dns/setup`, { method: 'POST', body: { record, replaceMx } }),
      confirmMxReplacement,
    )
    let checked = json?.dns
    if (json?.domain && json.dns) view.value = { domain: json.domain, dns: json.dns }
    else if (json) checked = await loadDns()
    // Upstream 7552904: say whether the record is live, waiting for public DNS, or still not in the zone.
    const result = checked?.audit?.[record]
    if (result) {
      const toast = { id: `dns-setup-${record}`, duration: 8000 }
      const values = { label: result.label }
      if (result.status === 'ok') toasts.add({ ...toast, title: t('domains.recordReady', values), color: 'success' })
      else if (result.inZone === false) toasts.add({ ...toast, title: t('domains.recordNotAdded', values), color: 'error' })
      else toasts.add({ ...toast, title: t('domains.recordPending', values), color: 'neutral' })
    }
    void refresh()
    return !!json
  } catch (error) {
    const message = errorMessage(error, t('domains.dnsSetupFailed'))
    setupMessage.value = message
    toasts.add({ id: `dns-setup-${record}`, title: message, color: 'error', duration: 8000 })
    return false
  } finally {
    setupRecord.value = null
  }
}

// Asks DNS again instead of the saved audit.
async function recheckDns() {
  const id = domain.value?.id
  if (!id) return
  rechecking.value = true
  dnsError.value = null
  try {
    // The recheck answers with the fresh view, so its audit is the one the toast reports.
    const json = await api<{ domain?: Domain, dns?: DomainDnsView }>(`/api/domains/${id}/dns?recheck=true`)
    let dns = json.dns
    if (json.domain && json.dns) view.value = { domain: json.domain, dns: json.dns }
    else dns = await loadDns()
    const records = Object.values(dns?.audit ?? {})
    const waiting = records.filter(item => item.inZone).map(item => item.label)
    const absent = records.filter(item => item.inZone === false).map(item => item.label)
    if (absent.length) toasts.add({ id: 'dns-recheck', title: t('domains.recordsNotInZone', { list: absent.join(', ') }), color: 'error', duration: 8000 })
    else if (waiting.length) toasts.add({ id: 'dns-recheck', title: t('domains.recordsPending', { list: waiting.join(', ') }), color: 'neutral', duration: 8000 })
    else toasts.add({ id: 'dns-recheck', title: t('domains.dnsChecked'), color: 'success' })
    void refresh()
  } catch (error) {
    const message = errorMessage(error, t('domains.dnsLoadFailed'))
    dnsError.value = message
    toasts.add({ id: 'dns-recheck', title: message, color: 'error' })
  } finally {
    rechecking.value = false
  }
}
</script>

<template>
  <AppPage id="domain" :title="hostname">
    <template #actions>
      <UButton color="neutral" variant="ghost" icon="i-lucide-arrow-left" to="/domains" :label="t('domains.title')" class="max-sm:hidden" />
      <UButton
        v-if="domain"
        color="neutral"
        variant="outline"
        icon="i-lucide-refresh-cw"
        :loading="rechecking"
        :label="rechecking ? t('domains.checking') : t('domains.recheckDns')"
        @click="recheckDns"
      />
    </template>
    <div v-if="status === 'pending' && !data" class="space-y-2">
      <USkeleton v-for="n in 3" :key="n" class="h-24 w-full rounded-lg" />
    </div>
    <UEmpty v-else-if="data && !domain" variant="outline" icon="i-lucide-globe" :title="t('domains.none')" />
    <template v-else-if="domain">
      <AdminEmailDomainDnsDetails
        v-if="view"
        :domain="view.domain"
        :dns="view.dns"
        :sending-busy="sendingBusy"
        :sending-message="sendingMessage"
        :receiving-busy="receivingBusy"
        :receiving-message="receivingMessage"
        :setup-record="setupRecord"
        :setup-message="setupMessage"
        :setup="setupDns"
        :rechecking="rechecking"
        @recheck="recheckDns"
        @sending-change="changeSendingProvider"
        @receiving-change="changeReceivingProvider"
        @dns-changed="refreshDns"
      />
      <UAlert v-else-if="dnsError" role="alert" color="error" variant="subtle" :title="dnsError" />
      <div v-else class="space-y-3">
        <USkeleton class="h-4 w-28" />
        <USkeleton class="h-3 w-96 max-w-full" />
        <USkeleton v-for="n in 4" :key="n" class="h-16 w-full rounded-lg" />
      </div>
    </template>
  </AppPage>
</template>

<script setup lang="ts">
// Admin > Deliverability > Reports and encryption: DMARC, TLS-RPT, MTA-STS and the list mode.
// Ported from upstream's plugin-app-email src/pages/(admin)/deliverability/reports/page.tsx and ReportsSection.tsx.
import type { TabsItem } from '@nuxt/ui'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', requireMailbox: true } })
const { t } = useLanguage()
const { domains, domainId, days, settings, error, query } = useDeliverability()

const tab = ref('reports')
const tabs = computed<TabsItem[]>(() => [
  { value: 'reports', label: t('dmarc.tab.reports') },
  { value: 'tls', label: t('dmarc.tab.tls') },
  { value: 'mtasts', label: t('dmarc.tab.mtasts') },
  { value: 'settings', label: t('deliverability.simple.advanced.settings') },
])
</script>

<template>
  <AdminSystemPage id="deliverability-reports" :title="t('deliverability.simple.reports.title')">
    <template #actions>
      <template v-if="domains?.length">
        <AdminEmailDeliverabilityPickers v-model:domain-id="domainId" v-model:days="days" :domains="domains" />
      </template>
    </template>
    <UButton
      color="neutral"
      variant="link"
      icon="i-lucide-arrow-left"
      class="-ms-2.5"
      :label="t('deliverability.title')"
      :to="{ path: '/deliverability', query }"
    />
    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />
    <UEmpty v-if="domains?.length === 0" icon="i-lucide-globe" :description="t('deliverability.noDomains')" />
    <USkeleton v-if="!domains && !error" class="h-64 w-full rounded-lg" />
    <section v-if="domains && domainId" :key="domainId" class="space-y-4">
      <UTabs v-model="tab" :items="tabs" :content="false" variant="link" />
      <AdminEmailDeliverabilityDmarcTab v-if="tab === 'reports'" :domain-id="domainId" :days="days" />
      <AdminEmailDeliverabilityTlsTab v-else-if="tab === 'tls'" :domain-id="domainId" :days="days" />
      <AdminEmailDeliverabilityMtaStsTab v-else-if="tab === 'mtasts'" :domain-id="domainId" />
      <AdminEmailDeliverabilitySettingsPanel v-else-if="settings" v-model:settings="settings" />
    </section>
  </AdminSystemPage>
</template>

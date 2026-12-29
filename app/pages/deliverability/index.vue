<script setup lang="ts">
// Admin > Deliverability: setup checklist, sending totals and the blocked list for one domain.
// Ported from upstream's plugin-app-email src/pages/(admin)/deliverability/page.tsx.
definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', requireMailbox: true } })
const { t } = useLanguage()
const { domains, domainId, days, settings, error, query } = useDeliverability()
</script>

<template>
  <AdminSystemPage id="deliverability" :title="t('deliverability.title')" :description="t('deliverability.simple.description')">
    <template v-if="domains?.length" #actions>
      <AdminEmailDeliverabilityPickers v-model:domain-id="domainId" v-model:days="days" :domains="domains" />
      <UTooltip :text="t('deliverability.simple.reports.title')">
        <UButton color="neutral" variant="ghost" icon="i-lucide-chart-column" :aria-label="t('deliverability.simple.reports.title')" :to="{ path: '/deliverability/reports', query }" />
      </UTooltip>
    </template>
    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />
    <UEmpty v-if="domains?.length === 0" icon="i-lucide-globe" :description="t('deliverability.noDomains')" />
    <USkeleton v-if="!domains && !error" class="h-64 w-full rounded-lg" />
    <div v-if="domains && domainId" :key="domainId" class="space-y-6">
      <AdminEmailDeliverabilitySetup v-model:settings="settings" :domain-id="domainId" />
      <AdminEmailDeliverabilitySending :domain-id="domainId" :days="days" :tracking="settings?.suppressionMode !== 'off'" />
      <AdminEmailDeliverabilitySuppressions :domain-id="domainId" />
    </div>
  </AdminSystemPage>
</template>

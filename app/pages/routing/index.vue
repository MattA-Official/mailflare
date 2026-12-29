<script setup lang="ts">
// Domain routing admin: the domain picker and Add route beside the title, then the rules as a table.
// Ported from upstream app-email's src/pages/(admin)/routing/page.tsx.
import { errorMessage } from '~/utils/admin/email/domains'
import { fetchAdminRoutingDomains } from '~/utils/admin/email/routing'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', requireMailbox: true } })
const { t } = useLanguage()

const { data: domains, status, error } = useAsyncData('admin-routing-domains', fetchAdminRoutingDomains)
const domainId = ref<string | undefined>()
const selectedDomain = computed(() => domains.value?.find(domain => domain.id === domainId.value) ?? domains.value?.[0])
const domainItems = computed(() => (domains.value ?? []).map(domain => ({ label: domain.hostname, value: domain.id })))
const createOpen = ref(false)
</script>

<template>
  <AppPage id="routing" :title="t('routingAdmin.title')" :description="t('routingAdmin.description')" wide>
    <template v-if="selectedDomain" #actions>
      <USelect :model-value="selectedDomain.id" :items="domainItems" :aria-label="t('routingAdmin.domain')" class="w-auto min-w-36" @update:model-value="value => domainId = value as string" />
      <UButton icon="i-lucide-plus" :label="t('routing.addRoute')" @click="createOpen = true" />
    </template>
    <USkeleton v-if="status === 'pending' && !domains" class="h-10 w-full" />
    <UAlert v-else-if="error" role="alert" color="error" variant="subtle" :title="errorMessage(error, t('routing.requestFailed'))" />
    <UEmpty v-else-if="!domains?.length" variant="outline" icon="i-lucide-route" :description="t('routingAdmin.addDomainFirst')" />
    <AdminEmailDomainRouting v-if="selectedDomain" :key="selectedDomain.id" v-model:create-open="createOpen" :domain="selectedDomain" headerless />
  </AppPage>
</template>

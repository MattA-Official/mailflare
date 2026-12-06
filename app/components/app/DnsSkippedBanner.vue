<script setup lang="ts">
// Warns when a domain was added without its DNS records (upstream dns-skipped-banner); the fix is on
// the Domains page. Advisory: a failed read just hides it.
type SkippedDomain = { id: string, hostname: string, dnsSkipped?: boolean }

const { t } = useLanguage()
const user = useCurrentUser()
const canManage = computed(() => !!user.value && (user.value.isPrimaryAdmin || (user.value.role === 'admin' && user.value.canManageDomains)))

const { data: domains } = useAsyncData(
  'dns-skipped-domains',
  () => api<{ domains?: SkippedDomain[] }>('/api/domains', { redirectOnUnauthorized: false })
    .then(data => (data.domains ?? []).filter(domain => domain.dnsSkipped))
    // Hidden when it cannot be read.
    .catch(() => [] as SkippedDomain[]),
  { default: () => [] },
)

</script>

<template>
  <UAlert
    v-if="domains.length"
    role="status"
    color="warning"
    variant="subtle"
    icon="i-lucide-triangle-alert"
    :title="t('dnsSkipped.warning', { domains: domains.map(domain => domain.hostname).join(', ') })"
    :actions="canManage ? [
      { label: t('dnsSkipped.review'), to: '/domains', color: 'warning', variant: 'outline', trailingIcon: 'i-lucide-arrow-right' },
    ] : undefined"
    orientation="horizontal"
    class="rounded-none border-x-0 border-t-0"
  />
</template>

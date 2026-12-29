<script setup lang="ts">
// Admin > Webhooks > Events: the newest deliveries across webhooks, or of one.
// Ported from upstream app-email's src/pages/(admin)/webhooks/events/page.tsx.
import { fetchWebhooks } from '~/utils/admin/email/webhooks'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })
const { t } = useLanguage()
const route = useRoute()
const router = useRouter()
const { data: webhooks } = useAsyncData('admin-webhooks', fetchWebhooks)

const ALL = '__all'
const webhookId = computed(() => (typeof route.query.webhook === 'string' && route.query.webhook ? route.query.webhook : null))
const selected = computed({
  get: () => webhookId.value ?? ALL,
  set: (value: string) => void router.replace({ path: '/webhooks/events', query: value === ALL ? {} : { webhook: value } }),
})
const items = computed(() => [{ value: ALL, label: t('webhooks.allEndpoints') }, ...(webhooks.value ?? []).map(hook => ({ value: hook.id, label: hook.url }))])
</script>

<template>
  <AppPage id="webhook-events" :title="t('webhooks.eventsTitle')" wide>
    <template #actions>
      <UButton color="neutral" variant="ghost" icon="i-lucide-arrow-left" to="/webhooks" :label="t('webhooks.title')" />
      <USelect v-model="selected" :items="items" :aria-label="t('webhooks.endpointUrl')" class="w-auto max-w-72" />
    </template>
    <AdminEmailWebhookDeliveries :webhook-id="webhookId" all />
  </AppPage>
</template>

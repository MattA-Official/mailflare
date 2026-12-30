<script setup lang="ts">
// Receiving for a domain: a status header with the service menu. Ported from upstream's
// src/app/(admin)/domains/ReceivingSetupSection.tsx; the fork receives through Cloudflare Email Routing only, so
// Resend, SES, IMAP and plugin providers are gone.
import type { Domain, ReceivingProvider } from '~/types/admin/email/domains'
import { errorMessage } from '~/utils/admin/email/domains'
import { useAdminConfirm } from '~/utils/admin/email/confirm'

const props = defineProps<{ domain: Domain, busy?: boolean, message?: string | null, cloudflareOk: boolean }>()
const emit = defineEmits<{ change: [ReceivingProvider] }>()
const { t } = useLanguage()
const { confirm } = useAdminConfirm()
const removing = ref(false)
const error = ref('')

// Whether Cloudflare still has this domain set up; null when it cannot be checked.
const { data: presence, refresh: loadPresence } = useAsyncData(
  () => `domain-receiving-presence:${props.domain.id}`,
  () => api<{ cloudflare?: boolean | null }>(`/api/domains/${props.domain.id}/receiving`).then(json => json.cloudflare ?? null).catch(() => null),
  { watch: [() => props.domain.receivingProvider] },
)

const title = computed(() => t('domains.opt.cfRouting'))
const selected = computed(() => props.domain.receivingProvider === 'cloudflare')

async function cleanUp() {
  if (!(await confirm({ title: t('domains.cleanUp'), description: t('domains.removeReceivingConfirm', { title: title.value, host: props.domain.hostname }), color: 'error', confirmLabel: t('domains.cleanUp') }))) return
  removing.value = true
  error.value = ''
  try {
    await api(`/api/domains/${props.domain.id}/receiving`, { method: 'DELETE', body: { target: 'cloudflare' } })
    await loadPresence()
  } catch (err) {
    error.value = errorMessage(err, t('domains.removeConfigFailed'))
  } finally {
    removing.value = false
  }
}

const cleanups = computed(() => (!selected.value && presence.value
  ? [{ title: title.value, busy: removing.value, disabled: removing.value, run: () => void cleanUp() }]
  : []))
</script>

<template>
  <AdminEmailDomainSection
    :title="t('domains.receivingEmail')"
    :ok="selected ? cloudflareOk : null"
    :value="domain.receivingProvider"
    :options="[{ id: 'cloudflare', title }]"
    :disabled="busy"
    :cleanups="cleanups"
    :error="message || error"
    :storage-key="`${domain.id}:receiving`"
    @change="provider => emit('change', provider as ReceivingProvider)"
  >
    <template v-if="selected" #inline>
      <slot />
    </template>
  </AdminEmailDomainSection>
</template>

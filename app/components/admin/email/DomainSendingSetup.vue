<script setup lang="ts">
// Sending for a domain: a status header with the service menu. Ported from upstream's
// src/app/(admin)/domains/SendingSetupSection.tsx; the fork sends through Cloudflare Email Sending only, so
// Resend, SES, SMTP and plugin providers are gone.
import type { Domain, SendingProvider } from '~/types/admin/email/domains'
import { errorMessage } from '~/utils/admin/email/domains'
import { useAdminConfirm } from '~/utils/admin/email/confirm'

const props = defineProps<{ domain: Domain, busy?: boolean, message?: string | null, cloudflareOk: boolean }>()
const emit = defineEmits<{ change: [SendingProvider] }>()
const { t } = useLanguage()
const { confirm } = useAdminConfirm()
const removing = ref(false)
const error = ref('')

// Whether Cloudflare still has this domain set up; null when it cannot be checked.
const { data: presence, refresh: loadPresence } = useAsyncData(
  () => `domain-sending-presence:${props.domain.id}`,
  () => api<{ cloudflare?: boolean | null }>(`/api/domains/${props.domain.id}/sending`).then(json => json.cloudflare ?? null).catch(() => null),
  { watch: [() => props.domain.sendingProvider] },
)

const title = computed(() => t('domains.opt.cfEmail'))
const selected = computed(() => props.domain.sendingProvider === 'cloudflare')

async function cleanUp() {
  if (!(await confirm({ title: t('domains.cleanUp'), description: t('domains.removeSendingConfirm', { title: title.value, host: props.domain.hostname }), color: 'error', confirmLabel: t('domains.cleanUp') }))) return
  removing.value = true
  error.value = ''
  try {
    await api(`/api/domains/${props.domain.id}/sending`, { method: 'DELETE', body: { target: 'cloudflare' } })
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
    :title="t('domains.sendingEmail')"
    :ok="selected ? cloudflareOk : null"
    :value="domain.sendingProvider"
    :options="[{ id: 'cloudflare', title }]"
    :disabled="busy"
    :cleanups="cleanups"
    :error="message || error"
    :storage-key="`${domain.id}:sending`"
    @change="provider => emit('change', provider as SendingProvider)"
  >
    <template v-if="selected" #inline>
      <slot />
    </template>
  </AdminEmailDomainSection>
</template>

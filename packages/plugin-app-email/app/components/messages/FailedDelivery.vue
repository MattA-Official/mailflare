<script setup lang="ts">
// Why an outbound message was not sent, with a resend when the server says it is safe
// (upstream plugin-app-email src/system/components/messages/failed-delivery.tsx).
import type { OutboundFailure } from '~/types/messages'
import { authFetch } from '~/utils/auth-client'
import { clearMessageDetailCache } from '~/utils/messages/detail-cache'

const props = defineProps<{ messageId: string, failure?: OutboundFailure | null }>()

const reasonKey = {
  preparation: 'message.delivery.preparation',
  rejected: 'message.delivery.rejected',
  temporary: 'message.delivery.temporary',
  unconfirmed: 'message.delivery.unconfirmed',
} as const

const { t } = useLanguage()
const pending = ref(false)
const retryFailed = ref(false)
const version = computed(() => props.failure?.retryVersion)
const unconfirmed = computed(() => !props.failure || props.failure.kind === 'unconfirmed' || !!props.failure.outcomeUnknown)
const reason = computed(() => t(props.failure?.reference === 'Cloudflare 10208'
  ? 'message.delivery.cloudflarePlan'
  : reasonKey[props.failure?.kind ?? 'unconfirmed']))

async function retry() {
  if (!version.value || pending.value) return
  pending.value = true
  retryFailed.value = false
  try {
    const response = await authFetch(`/api/messages/${encodeURIComponent(props.messageId)}/retry-delivery`, {
      method: 'POST',
      headers: { 'If-Match': `"${version.value}"` },
    })
    retryFailed.value = !response.ok
  } catch {
    retryFailed.value = true
  } finally {
    clearMessageDetailCache()
    window.dispatchEvent(new Event('mailflare:messages-changed'))
    pending.value = false
  }
}
</script>

<template>
  <UAlert
    :color="unconfirmed ? 'warning' : 'error'"
    variant="subtle"
    icon="i-lucide-circle-alert"
    :aria-busy="pending"
    orientation="horizontal"
    :title="t(unconfirmed ? 'message.delivery.unknownTitle' : 'message.delivery.failedTitle')"
    :actions="version ? [{
      label: t(pending ? 'message.delivery.resending' : 'message.delivery.resend'),
      color: 'neutral',
      variant: 'outline',
      size: 'sm',
      disabled: pending,
      loading: pending,
      onClick: () => { void retry() },
    }] : undefined"
  >
    <template #description>
      <p>{{ reason }}<template v-if="failure?.reference"> ({{ failure.reference }})</template></p>
      <p v-if="failure?.outcomeUnknown">{{ t('message.delivery.unconfirmed') }}</p>
      <p v-if="retryFailed" role="alert">{{ t('message.delivery.retryFailed') }}</p>
    </template>
  </UAlert>
</template>

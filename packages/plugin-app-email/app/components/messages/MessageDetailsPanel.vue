<script setup lang="ts">
// The chevron beside a message's recipients that opens its sender, recipients and authentication results in a
// popup. Ported from upstream app-email's src/system/components/messages/message-details-panel.tsx (06ffa4a's
// redesign); authentication loads only while the popup is open.
import { splitEmailAddressList } from '#lib/email/address'
import { formatRecipientAddressList } from '../../../src/system/lib/email/recipient-display'
import { formatUserDate } from '#lib/time/utils'
import { useMessageAuthentication } from '~/composables/messages/useMessageAuthentication'
import {
  getOriginalSender,
  getReplyToEntries,
  hasDomainMismatchWarning,
  hasFailingAuthenticationCheck,
  hasSenderNameAddressMismatch,
  isReplyToDifferent,
} from '~/utils/messages/message-details-utils'
import type { MessageDetailsMessage } from '~/utils/messages/types'

const props = defineProps<{ message: MessageDetailsMessage }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useLanguage()
const sourceOpen = ref(false)
// Asked for only once the popup has opened.
const authenticationId = computed(() => open.value ? props.message.id : null)
const { authentication, failed: authenticationFailed, loading } = useMessageAuthentication(authenticationId, () => props.message.direction)

const original = computed(() => getOriginalSender(props.message.fromAddr))
const contactName = computed(() => props.message.fromContactName?.trim())
const showContactName = computed(() => props.message.direction === 'inbound' && !!contactName.value && contactName.value !== original.value.name)
const results = computed(() => authentication.value?.available ? authentication.value : null)

type Row = { label: string, value: string, warning?: string | null, name?: string }
const rows = computed<Row[]>(() => {
  const message = props.message
  const list: Row[] = [{
    label: t('source.from'),
    value: original.value.address,
    name: original.value.name || undefined,
    warning: hasSenderNameAddressMismatch(message) ? t('message.detailsSenderWarning') : null,
  }]
  if (showContactName.value) list.push({ label: t('message.detailsContact'), value: contactName.value ?? '' })
  if (getReplyToEntries(message.replyTo).length > 0) {
    list.push({ label: t('message.detailsReplyTo'), value: formatRecipientAddressList(message.replyTo, 'full'), warning: isReplyToDifferent(message) ? t('message.detailsReplyToWarning') : null })
  }
  list.push({ label: t('source.to'), value: formatRecipientAddressList(message.toAddr, 'full') || '—' })
  if (splitEmailAddressList(message.ccAddr).length > 0) list.push({ label: t('message.cc'), value: formatRecipientAddressList(message.ccAddr, 'full') })
  if (splitEmailAddressList(message.bccAddr).length > 0) list.push({ label: t('message.bcc'), value: formatRecipientAddressList(message.bccAddr, 'full') })
  list.push({ label: t('message.date'), value: formatUserDate(message.createdAt, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) })
  list.push({ label: t('source.subject'), value: message.subject?.trim() || t('list.noSubject') })
  if (results.value?.mailedBy) list.push({ label: t('message.detailsMailedBy'), value: results.value.mailedBy })
  if (results.value?.signedBy) list.push({ label: t('message.detailsSignedBy'), value: results.value.signedBy })
  return list
})
const checks = computed(() => {
  const value = results.value
  return value ? ([['SPF', value.spf], ['DKIM', value.dkim], ['DMARC', value.dmarc]] as const) : []
})

function statusTone(status: string | undefined): string {
  if (status === 'PASS') return 'text-success'
  if (status === 'FAIL' || status === 'SOFTFAIL' || status === 'PERMERROR') return 'text-error'
  if (status === 'TEMPERROR' || status === 'NEUTRAL' || status === 'NONE') return 'text-warning'
  return 'text-default'
}

function showOriginal() {
  open.value = false
  sourceOpen.value = true
}
</script>

<template>
  <!-- The popup sits in a card that toggles on click, so clicks stop here. -->
  <span class="inline-flex shrink-0" @click.stop @keydown.stop>
    <UPopover v-model:open="open" :content="{ align: 'start', sideOffset: 4, collisionPadding: 8 }" :ui="{ content: 'w-[min(30rem,calc(100vw-1rem))] max-h-(--reka-popover-content-available-height) overflow-y-auto p-4 text-xs' }">
      <UButton
        icon="i-lucide-chevron-down"
        color="neutral"
        variant="ghost"
        size="xs"
        square
        class="size-4 p-0"
        :aria-label="t('message.details')"
        :title="t('message.details')"
      />
      <template #content>
        <dl class="space-y-2">
          <div v-for="row in rows" :key="row.label" class="grid grid-cols-[84px_minmax(0,1fr)] gap-3">
            <dt class="text-right lowercase text-muted">{{ row.label }}:</dt>
            <dd class="min-w-0 break-words text-highlighted">
              <template v-if="row.name"><span class="font-semibold">{{ row.name }}</span> <span class="text-muted">&lt;{{ row.value }}&gt;</span></template>
              <template v-else>{{ row.value }}</template>
              <span v-if="row.warning" class="mt-0.5 flex items-start gap-1 text-warning">
                <UIcon name="i-lucide-triangle-alert" class="mt-px size-3 shrink-0" aria-hidden="true" />
                <span>{{ row.warning }}</span>
              </span>
            </dd>
          </div>
          <div v-if="message.direction === 'inbound'" class="grid grid-cols-[84px_minmax(0,1fr)] gap-3">
            <dt class="text-right lowercase text-muted">{{ t('message.detailsSecurity') }}:</dt>
            <dd class="min-w-0 break-words text-highlighted">
              <template v-if="authenticationFailed">{{ t('message.detailsAuthenticationError') }}</template>
              <template v-else-if="loading">{{ t('message.detailsChecking') }}</template>
              <template v-else-if="!results">{{ t('message.detailsAuthenticationUnavailable') }}</template>
              <template v-else>
                <p v-if="results.encryption">{{ results.encryption }}</p>
                <p class="flex flex-wrap gap-x-3">
                  <span v-for="[method, result] in checks" :key="method" :title="result?.detail ?? undefined">
                    {{ method }} <span class="font-medium" :class="statusTone(result?.status)">{{ result?.status ?? t('source.noResult') }}</span>
                  </span>
                </p>
                <p v-if="hasDomainMismatchWarning(results)" class="mt-1 flex items-start gap-1.5 text-warning">
                  <UIcon name="i-lucide-shield-alert" class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span>{{ t('message.detailsDomainMismatch') }}</span>
                </p>
                <p v-if="hasFailingAuthenticationCheck(results)" class="mt-1 text-muted">{{ t('message.detailsAuthenticationFailureNote') }}</p>
              </template>
            </dd>
          </div>
        </dl>
        <UButton variant="link" size="xs" icon="i-lucide-external-link" :label="t('message.showOriginal')" class="mt-3 ms-24 px-0" @click="showOriginal" />
      </template>
    </UPopover>
    <MessagesMessageSourceDialog v-model:open="sourceOpen" :message-id="message.id" />
  </span>
</template>

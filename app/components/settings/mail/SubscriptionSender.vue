<script setup lang="ts">
// The sender cell of the Subscriptions list: name, address, mailbox and the unsubscribe badges.
// Ported from SenderCell in upstream's app-email subscription-parts.tsx.
import type { SubscriptionRowData, SubscriptionRowView } from '#lib/promotions/subscriptions-ui-types'
import { formatUserDate } from '#lib/time/utils'

const props = defineProps<{ row: SubscriptionRowData, view: SubscriptionRowView, mailboxLabel?: string }>()
const { t } = useLanguage()
const named = computed(() => !!props.row.displayName && props.row.displayName !== props.row.senderAddress)
</script>

<template>
  <div class="min-w-0">
    <p v-if="named" class="truncate font-medium text-highlighted">{{ row.displayName }}</p>
    <p class="truncate" :class="named ? 'text-sm text-muted' : 'font-medium text-highlighted'">{{ row.senderAddress }}</p>
    <p v-if="mailboxLabel" class="truncate text-xs text-muted">{{ mailboxLabel }}</p>
    <p v-if="view.unsubscribedOn || view.stillSending" class="mt-1 flex flex-wrap gap-1.5">
      <UBadge v-if="view.unsubscribedOn" color="success" variant="soft" size="sm" :label="t('subscriptions.unsubscribedOn', { date: formatUserDate(view.unsubscribedOn, { year: 'numeric', month: 'short', day: 'numeric' }) })" />
      <UTooltip v-if="view.stillSending" :text="t('subscriptions.stillSendingHelp')">
        <UBadge color="warning" variant="soft" size="sm">
          {{ t('subscriptions.stillSending') }}
          <span class="sr-only">. {{ t('subscriptions.stillSendingHelp') }}</span>
        </UBadge>
      </UTooltip>
    </p>
  </div>
</template>

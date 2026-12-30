<script setup lang="ts">
// Ported from legacy/src/components/settings/mailbox-signature-form.tsx: one row edited in place,
// with a preview of an HTML signature below it.
import { getMailboxAddress, isHtmlSignature, updateMailboxSignature } from '~/utils/settings/account/mailbox'

const { t } = useLanguage()
const toast = useToast()
const { selectedMailbox, setSelectedMailbox, isLoading } = useSelectedMailbox()

const canManage = computed(() => selectedMailbox.value?.permission === 'full_access')
const signature = computed(() => selectedMailbox.value?.signature ?? '')

async function save(next: string) {
  const mailbox = selectedMailbox.value
  if (!mailbox) return
  const saved = await updateMailboxSignature(mailbox.id, next)
  setSelectedMailbox({ ...mailbox, signature: saved })
  toast.add({ title: t('common.saved'), color: 'success' })
}
</script>

<template>
  <USkeleton v-if="isLoading" class="h-14 w-full" />
  <p v-else-if="!selectedMailbox" class="text-sm text-muted">
    {{ t('settings.signature.selectInbox') }}
  </p>
  <div v-else class="space-y-4">
    <SettingsEditableRow
      id="mailboxSignature"
      multiline
      :title="t('settings.signature.for', { address: getMailboxAddress(selectedMailbox) })"
      :description="canManage ? t('settings.signature.hint') : t('settings.signature.needFullAccess')"
      :value="signature"
      :placeholder="t('settings.signature.placeholder')"
      :disabled="!canManage"
      :save="save"
    />
    <div v-if="isHtmlSignature(signature)" class="space-y-2">
      <p class="text-xs font-medium text-muted">
        {{ t('settings.signature.preview') }}
      </p>
      <SettingsAccountSignaturePreview :html="signature" />
    </div>
  </div>
</template>

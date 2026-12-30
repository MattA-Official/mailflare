<script setup lang="ts">
// Out-of-office reply for the selected mailbox. Ported from
// legacy/src/components/settings/mailbox-auto-reply-form.tsx: the switch saves at once, and subject
// and message are rows edited in place. Switching on without a message waits for the message.
interface AutoReplySettings { enabled: boolean, subject: string, body: string }
interface AutoReplyResponse { mailbox?: { autoReplyEnabled: boolean, autoReplySubject: string, autoReplyBody: string } }

const { t } = useLanguage()
const toast = useToast()
const { selectedMailbox, setSelectedMailbox, isLoading } = useSelectedMailbox()
const settings = reactive<AutoReplySettings>({ enabled: false, subject: 'Out of office', body: '' })
const status = ref<string | null>(null)
const saving = ref(false)

function fromMailbox(): AutoReplySettings {
  const mailbox = selectedMailbox.value
  return { enabled: mailbox?.autoReplyEnabled ?? false, subject: mailbox?.autoReplySubject ?? 'Out of office', body: mailbox?.autoReplyBody ?? '' }
}

watch(
  () => [selectedMailbox.value?.id, selectedMailbox.value?.autoReplyEnabled, selectedMailbox.value?.autoReplySubject, selectedMailbox.value?.autoReplyBody],
  () => { Object.assign(settings, fromMailbox()) },
  { immediate: true }
)

const address = computed(() => selectedMailbox.value ? `${selectedMailbox.value.localPart}@${selectedMailbox.value.hostname}` : '')
const canManage = computed(() => selectedMailbox.value?.permission === 'full_access')

async function save(next: AutoReplySettings) {
  const mailbox = selectedMailbox.value
  if (!mailbox) return
  if (next.enabled && !next.body.trim()) throw new Error(t('settings.autoReply.needMessage'))
  const data = await api<AutoReplyResponse>(`/api/mailboxes/${mailbox.id}`, {
    method: 'PATCH',
    body: { autoReplyEnabled: next.enabled, autoReplySubject: next.subject, autoReplyBody: next.body }
  })
  if (!data.mailbox) throw new Error(t('settings.autoReply.failed'))
  Object.assign(settings, { enabled: data.mailbox.autoReplyEnabled, subject: data.mailbox.autoReplySubject, body: data.mailbox.autoReplyBody })
  status.value = null
  setSelectedMailbox({ ...mailbox, autoReplyEnabled: settings.enabled, autoReplySubject: settings.subject, autoReplyBody: settings.body })
  toast.add({ title: t('common.saved'), color: 'success' })
}

async function toggle(enabled: boolean) {
  settings.enabled = enabled
  status.value = null
  if (enabled && !settings.body.trim()) {
    status.value = t('settings.autoReply.needMessage')
    return
  }
  saving.value = true
  try {
    await save({ ...settings })
  } catch (cause) {
    Object.assign(settings, fromMailbox())
    status.value = cause instanceof Error ? cause.message : t('settings.autoReply.failed')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <USkeleton v-if="isLoading" class="h-14 w-full" />
  <p v-else-if="!selectedMailbox" class="text-sm text-muted">{{ t('settings.autoReply.selectInbox') }}</p>
  <div v-else>
    <SettingsMailSettingRow :title="t('settings.autoReply.enableFor', { address })" :description="t('settings.autoReply.limit')">
      <USwitch :model-value="settings.enabled" :disabled="!canManage || saving" :aria-label="t('settings.autoReply.enableFor', { address })" @update:model-value="toggle" />
    </SettingsMailSettingRow>
    <template v-if="settings.enabled">
      <SettingsEditableRow
        id="autoReplySubject"
        :title="t('settings.autoReply.subject')"
        :value="settings.subject"
        :placeholder="t('settings.autoReply.subjectPlaceholder')"
        :disabled="!canManage"
        :save="subject => save({ ...settings, subject })"
      />
      <SettingsEditableRow
        id="autoReplyBody"
        multiline
        :title="t('settings.autoReply.message')"
        :value="settings.body"
        :placeholder="t('settings.autoReply.messagePlaceholder')"
        :disabled="!canManage"
        :save="body => save({ ...settings, body })"
      />
    </template>
    <p v-if="!canManage" class="text-sm text-muted">{{ t('settings.autoReply.needFullAccess') }}</p>
    <UAlert v-if="status" role="alert" color="error" variant="subtle" :title="status" class="mt-2" />
  </div>
</template>

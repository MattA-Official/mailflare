<script setup lang="ts">
// The emails the assistant prepared, to read, edit and accept. Nothing leaves before a button is pressed.
// Ported from legacy/src/components/agent/email-batch-card.tsx, email-batch-client.ts and email-batch-utils.ts.
import type { AgentBatchEmail, AgentBatchRequest, AgentBatchResponse, AgentEmailBatch } from '#lib/agent/types'
import type { TranslationKey } from '#lib/i18n/types'
import type { AgentMessage } from '~/types/agent/agent'
import { authFetch } from '~/utils/auth-client'
import { confirmDialog } from '~/utils/confirm-dialog'

const props = defineProps<{ item: AgentMessage }>()
const emit = defineEmits<{ update: [id: string, content: string] }>()
const { t } = useLanguage()

const edits = ref<Record<string, AgentBatchEmail>>({})
const excluded = ref<string[]>([])
const editingId = ref<string | null>(null)
const working = ref(false)
const error = ref<string | null>(null)

function parseEmailBatch(content: string): AgentEmailBatch | null {
  if (!content.startsWith('{')) return null
  try {
    const value = JSON.parse(content) as AgentEmailBatch
    return value?.action === 'propose_emails' && Array.isArray(value.items) ? value : null
  } catch {
    return null
  }
}

/** Still waiting for the user: never handled, or it failed and can be tried again. */
const isOpen = (email: AgentBatchEmail) => email.status === 'pending' || email.status === 'failed'

async function requestEmailBatch(body: AgentBatchRequest): Promise<AgentBatchResponse> {
  const response = await authFetch('/api/agent/email-batch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const result = await response.json() as AgentBatchResponse
  if (!response.ok) throw new Error(result.error || 'Could not process emails')
  return result
}

const batch = computed(() => parseEmailBatch(props.item.content))
const rows = computed(() => batch.value?.items.map(row => isOpen(row) ? edits.value[row.id] ?? row : row) ?? [])
const cancelled = computed(() => batch.value?.status === 'cancelled')
const open = computed(() => cancelled.value ? [] : rows.value.filter(isOpen))
const chosen = computed(() => open.value.filter(row => !excluded.value.includes(row.id)))
const editing = computed(() => rows.value.find(row => row.id === editingId.value) ?? null)
const editable = computed(() => !!editing.value && isOpen(editing.value) && !cancelled.value)

const update = (next: AgentEmailBatch) => emit('update', props.item.id, JSON.stringify(next))

function setIncluded(id: string, on: boolean) {
  excluded.value = on ? excluded.value.filter(item => item !== id) : [...excluded.value, id]
}

function edit(field: 'to' | 'subject' | 'body', value: string) {
  if (!editing.value) return
  edits.value = { ...edits.value, [editing.value.id]: { ...editing.value, [field]: value } }
}

async function run(action: 'send' | 'draft' | 'cancel') {
  const recordId = props.item.recordId
  const current = batch.value
  if (!recordId || !current) return
  working.value = true
  error.value = null
  try {
    if (action === 'cancel') {
      const { batch: next } = await requestEmailBatch({ toolMessageId: recordId, action })
      if (next) update(next)
      return
    }
    const selected = chosen.value
    if (action === 'send') {
      const { unfamiliarRecipients = [] } = await requestEmailBatch({ toolMessageId: recordId, action: 'check', recipients: selected.map(row => row.to.trim()) })
      const warning = unfamiliarRecipients.length ? `\n\n${t('agent.batch.unfamiliar', { list: unfamiliarRecipients.join(', ') })}` : ''
      if (!await confirmDialog({ title: t('agent.batch.confirmTitle', { count: selected.length }), message: `${t('agent.batch.confirmMessage', { from: current.from })}${warning}`, confirmLabel: t('agent.batch.send', { count: selected.length }) })) return
    }
    // One request per email, so a failure stops at one row and each result shows as it lands.
    for (const row of selected) {
      const { batch: next } = await requestEmailBatch({ toolMessageId: recordId, action, item: { id: row.id, to: row.to.trim(), subject: row.subject, body: row.body } })
      if (next) update(next)
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t('agent.panel.approveFailed')
  } finally {
    working.value = false
  }
}
</script>

<template>
  <div v-if="batch" class="space-y-2 rounded-2xl border border-default p-3 text-xs">
    <div>
      <p class="break-words text-sm font-medium text-highlighted">
        {{ t('agent.batch.heading', { title: batch.title, count: rows.length }) }}
      </p>
      <p class="break-words text-muted">
        {{ t('agent.batch.from', { from: batch.from }) }}
      </p>
    </div>
    <ul class="max-h-80 divide-y divide-default overflow-y-auto">
      <li v-for="row in rows" :key="row.id" class="flex items-center gap-2 py-1.5">
        <UCheckbox
          :model-value="isOpen(row) && !cancelled && !excluded.includes(row.id)"
          :disabled="!isOpen(row) || cancelled || working"
          :aria-label="t('agent.batch.include', { to: row.to })"
          @update:model-value="(on) => setIncluded(row.id, on === true)"
        />
        <div class="min-w-0 flex-1">
          <p class="truncate font-medium">
            {{ row.name ? `${row.name} · ${row.to}` : row.to }}
          </p>
          <p class="truncate text-muted">
            {{ row.subject }}
          </p>
          <p v-if="row.status !== 'pending'" :class="row.status === 'failed' ? 'break-words text-error' : 'text-muted'">
            {{ row.status === 'failed' ? row.error : t(`agent.batch.status.${row.status}` as TranslationKey) }}
          </p>
        </div>
        <UButton color="neutral" variant="ghost" size="sm" :disabled="working" :label="t(isOpen(row) && !cancelled ? 'agent.batch.edit' : 'agent.batch.view')" @click="editingId = row.id" />
      </li>
    </ul>
    <p v-if="batch.skipped.length > 0" class="break-words text-warning">
      {{ t('agent.batch.skipped', { list: batch.skipped.join(', ') }) }}
    </p>
    <p v-if="error" role="alert" class="break-words text-error">
      {{ error }}
    </p>
    <p v-if="cancelled" class="text-muted">
      {{ t('agent.batch.cancelled') }}
    </p>
    <div v-else-if="open.length > 0" class="flex flex-wrap items-center justify-end gap-2">
      <UButton color="neutral" variant="ghost" size="sm" :disabled="working || !item.recordId" :label="t('agent.batch.cancel')" @click="run('cancel')" />
      <UButton color="neutral" variant="outline" size="sm" :disabled="working || !item.recordId || !chosen.length" :label="t('agent.batch.saveDrafts')" @click="run('draft')" />
      <UButton size="sm" :disabled="working || !item.recordId || !chosen.length" :label="working ? t('agent.activity.approving') : t('agent.batch.send', { count: chosen.length })" @click="run('send')" />
    </div>

    <UModal :open="!!editing" :title="t(editable ? 'agent.batch.editTitle' : 'agent.batch.viewTitle')" @update:open="(value: boolean) => { if (!value) editingId = null }">
      <template v-if="editing" #body>
        <div class="space-y-3">
          <UFormField :label="t('agent.batch.to')" name="batch-email-to">
            <UInput id="batch-email-to" type="email" :readonly="!editable" :model-value="editing.to" class="w-full" @update:model-value="(value) => edit('to', String(value))" />
          </UFormField>
          <UFormField :label="t('agent.batch.subject')" name="batch-email-subject">
            <UInput id="batch-email-subject" :readonly="!editable" :maxlength="500" :model-value="editing.subject" class="w-full" @update:model-value="(value) => edit('subject', String(value))" />
          </UFormField>
          <UFormField :label="t('agent.batch.body')" name="batch-email-body">
            <UTextarea id="batch-email-body" :readonly="!editable" :maxlength="10000" :rows="10" :model-value="editing.body" class="w-full" @update:model-value="(value) => edit('body', String(value))" />
          </UFormField>
          <div class="flex justify-end">
            <UButton size="sm" :label="t('agent.batch.done')" @click="editingId = null" />
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>

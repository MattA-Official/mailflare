<script setup lang="ts">
// The emails the assistant prepared, to read, edit and accept. Nothing leaves before a button is pressed.
// Ported from legacy/src/components/agent/email-batch-card.tsx, email-batch-client.ts and email-batch-utils.ts.
import type { AgentBatchEmail, AgentBatchRequest, AgentBatchResponse, AgentEmailBatch } from '#lib/agent/types'
import type { TranslationKey } from '#lib/i18n/types'
import type { TableColumn, TableRow } from '@nuxt/ui'
import type { AgentMessage } from '~/types/agent/agent'
import { authFetch } from '~/utils/auth-client'
import { confirmDialog } from '~/utils/confirm-dialog'

const props = defineProps<{ item: AgentMessage }>()
const emit = defineEmits<{ update: [id: string, content: string] }>()
const { t } = useLanguage()

const edits = ref<Record<string, AgentBatchEmail>>({})
const excluded = ref<string[]>([])
const editingId = ref<string | null>(null)
// Table settings, as upstream's card (100369dc): long cells cut off by default, Edit buttons hidden (a row click opens it).
const wrap = ref(false)
const showActions = ref(false)
const menuOpen = ref(false)
const settingsItems = computed(() => [[
  { type: 'checkbox' as const, label: t('agent.batch.wrapText'), checked: wrap.value, onUpdateChecked: (on: boolean) => { wrap.value = on }, onSelect: (event: Event) => event.preventDefault() },
  { type: 'checkbox' as const, label: t('agent.batch.showActions'), checked: showActions.value, onUpdateChecked: (on: boolean) => { showActions.value = on }, onSelect: (event: Event) => event.preventDefault() },
]])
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

const columns = computed<TableColumn<AgentBatchEmail>[]>(() => [
  { id: 'include', meta: { class: { th: 'w-8', td: 'w-8' } } },
  { id: 'to', header: t('agent.batch.to'), meta: { class: { th: wrap.value ? '' : 'w-2/5' } } },
  { id: 'subject', header: t('agent.batch.subject') },
  ...(showActions.value ? [{ id: 'actions', meta: { class: { th: 'w-16', td: 'text-end whitespace-nowrap' } } }] : []),
])

function setAllIncluded(on: boolean) {
  excluded.value = on ? [] : open.value.map(row => row.id)
}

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
  <div v-if="batch" class="group/table space-y-2 rounded-2xl border border-default p-3 text-xs">
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <p class="break-words text-sm font-medium text-highlighted">
          {{ t('agent.batch.heading', { title: batch.title, count: rows.length }) }}
        </p>
        <p class="break-words text-muted">
          {{ t('agent.batch.from', { from: batch.from }) }}
        </p>
      </div>
      <div class="shrink-0 opacity-0 transition-opacity focus-within:opacity-100 group-hover/table:opacity-100 [@media(hover:none)]:opacity-100" :class="{ 'opacity-100': menuOpen }">
        <UDropdownMenu v-model:open="menuOpen" :items="settingsItems" :content="{ align: 'end' }">
          <UButton color="neutral" variant="ghost" size="xs" icon="i-lucide-settings" :aria-label="t('agent.batch.tableSettings')" />
        </UDropdownMenu>
      </div>
    </div>
    <UTable
      :data="rows"
      :columns="columns"
      class="max-h-96"
      :ui="{ base: wrap ? 'w-full' : 'w-full table-fixed', th: 'px-2 py-1.5 text-xs', td: wrap ? 'px-2 py-1.5 text-xs text-default whitespace-normal' : 'px-2 py-1.5 text-xs text-default', tr: 'cursor-pointer' }"
      @select="(_event: Event, row: TableRow<AgentBatchEmail>) => { editingId = row.original.id }"
    >
      <template #include-header>
        <UCheckbox
          :model-value="open.length > 0 && chosen.length === open.length"
          :disabled="!open.length || working"
          :aria-label="t('agent.batch.includeAll')"
          @update:model-value="(on) => setAllIncluded(on === true)"
        />
      </template>
      <template #include-cell="{ row }">
        <UCheckbox
          :model-value="isOpen(row.original) && !cancelled && !excluded.includes(row.original.id)"
          :disabled="!isOpen(row.original) || cancelled || working"
          :aria-label="t('agent.batch.include', { to: row.original.to })"
          @click.stop
          @update:model-value="(on) => setIncluded(row.original.id, on === true)"
        />
      </template>
      <template #to-cell="{ row }">
        <span class="block" :class="wrap ? 'break-all' : 'truncate'">{{ row.original.name ? `${row.original.name} · ${row.original.to}` : row.original.to }}</span>
      </template>
      <template #subject-cell="{ row }">
        <span class="block" :class="wrap ? 'break-words whitespace-normal' : 'truncate'">{{ row.original.subject }}</span>
        <span v-if="row.original.status !== 'pending'" class="block" :class="[wrap ? 'break-words whitespace-normal' : 'truncate', row.original.status === 'failed' ? 'text-error' : 'text-muted']">
          {{ row.original.status === 'failed' ? row.original.error : t(`agent.batch.status.${row.original.status}` as TranslationKey) }}
        </span>
      </template>
      <template #actions-cell="{ row }">
        <UButton color="neutral" variant="ghost" size="xs" :disabled="working" :label="t(isOpen(row.original) && !cancelled ? 'agent.batch.edit' : 'agent.batch.view')" @click.stop="editingId = row.original.id" />
      </template>
    </UTable>
    <p v-if="batch.skipped.length > 0" class="break-words text-warning">
      {{ t('agent.batch.skipped', { list: batch.skipped.join(', ') }) }}
    </p>
    <p v-if="error" role="alert" class="break-words text-error">
      {{ error }}
    </p>
    <p v-if="cancelled" class="text-muted">
      {{ t('agent.batch.cancelled') }}
    </p>
    <div v-else-if="open.length > 0" class="flex flex-wrap items-center justify-between gap-2">
      <UButton color="neutral" variant="ghost" size="sm" :disabled="working || !item.recordId" :label="t('agent.batch.cancel')" @click="run('cancel')" />
      <div class="flex flex-wrap items-center gap-2">
        <UButton color="neutral" variant="outline" size="sm" :disabled="working || !item.recordId || !chosen.length" :label="t('agent.batch.saveDrafts')" @click="run('draft')" />
        <UButton size="sm" :disabled="working || !item.recordId || !chosen.length" :label="working ? t('agent.activity.approving') : t('agent.batch.send', { count: chosen.length })" @click="run('send')" />
      </div>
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

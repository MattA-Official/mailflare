<script setup lang="ts">
// Rows of new accounts: name, address, password (when sign-in uses one) and personal email, typed in a
// table or imported from a CSV file. Ported from create-accounts-table.tsx.
import type { AccountDomain, BulkAccountDraft } from '~/types/admin/system/accounts'
import { accountFieldError } from '~/utils/admin/system/account-field-errors'
import { emptyAccountDraft } from '~/utils/admin/system/accounts'
import { BULK_TEMPLATE, parseBulkAccounts } from '~/utils/admin/system/bulk-accounts-utils'

const props = defineProps<{ needsPassword: boolean, domains: AccountDomain[], defaultDomainId: string }>()
const rows = defineModel<BulkAccountDraft[]>('rows', { required: true })
const { t } = useLanguage()
const toast = useToast()
const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
const selected = ref<Set<string>>(new Set())
const domainItems = computed(() => props.domains.map(domain => ({ label: domain.hostname, value: domain.id })))
const allSelected = computed(() => rows.value.length > 0 && rows.value.every(row => selected.value.has(row.id)))

function update(id: string, patch: Partial<BulkAccountDraft>) {
  rows.value = rows.value.map(row => (row.id === id ? { ...row, ...patch, error: undefined } : row))
}

function toggle(id: string, on: boolean) {
  const next = new Set(selected.value)
  if (on) next.add(id)
  else next.delete(id)
  selected.value = next
}

function removeSelected() {
  const left = rows.value.filter(row => !selected.value.has(row.id))
  rows.value = left.length ? left : [emptyAccountDraft(props.defaultDomainId)]
  selected.value = new Set()
}

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([BULK_TEMPLATE], { type: 'text/csv' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'accounts-template.csv'
  link.click()
  URL.revokeObjectURL(url)
}

/** Adds the rows of a CSV file (name, email, personal email, password) below what is already typed. */
async function importCsv(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const parsed = parseBulkAccounts(await file.text())
  if (!parsed.rows.length) {
    toast.add({ color: 'error', title: t('accounts.bulk.empty') })
    return
  }
  const added = parsed.rows.map((row): BulkAccountDraft => {
    const at = row.email.lastIndexOf('@')
    const host = row.email.slice(at + 1)
    return { id: crypto.randomUUID(), name: row.name, username: row.email.slice(0, at), domainId: props.domains.find(domain => domain.hostname.toLowerCase() === host)?.id ?? props.defaultDomainId, password: row.password, resetEmail: row.personalEmail }
  })
  const kept = rows.value.filter(row => row.name || row.username || row.password || row.resetEmail)
  rows.value = [...kept, ...added]
  if (parsed.invalid.length) toast.add({ color: 'error', title: t('accounts.bulk.skipped', { count: parsed.invalid.length }) })
}

const fieldClass = (bad: boolean) => ({ base: `px-0 ring-0 focus-visible:ring-0 bg-transparent ${bad ? 'text-error' : ''}` })
</script>

<template>
  <div class="space-y-2">
    <div class="overflow-x-auto">
      <table class="w-full min-w-[520px] text-sm">
        <thead class="text-left text-xs text-muted">
          <tr class="bg-elevated/50">
            <th class="w-8 py-1 pr-3 pl-1">
              <UCheckbox :model-value="allSelected" :aria-label="t('accounts.selectAll')" @update:model-value="selected = $event === true ? new Set(rows.map(row => row.id)) : new Set()" />
            </th>
            <th class="py-1 pr-3 font-semibold">{{ t('common.name') }}</th>
            <th class="py-1 pr-3 font-semibold">{{ t('auth.email') }}</th>
            <th v-if="needsPassword" class="py-1 pr-3 font-semibold">{{ t('auth.password') }}</th>
            <th class="py-1 pr-3 font-semibold">{{ t('oidc.setupCreated.personalEmail') }}</th>
          </tr>
        </thead>
        <tbody class="border-b border-default">
          <tr v-for="(row, index) in rows" :key="row.id" class="border-t border-default align-top">
            <td class="w-8 py-0.5 pr-3 pl-1">
              <div class="flex h-8 items-center">
                <UCheckbox :model-value="selected.has(row.id)" :aria-label="t('accounts.selectOne', { name: row.username || String(index + 1) })" @update:model-value="toggle(row.id, $event === true)" />
              </div>
            </td>
            <td class="py-0.5 pr-3">
              <UTooltip :text="accountFieldError('name', row.name) ? t(accountFieldError('name', row.name)!) : undefined" :disabled="!accountFieldError('name', row.name)">
                <UInput :model-value="row.name" variant="none" placeholder="…" :aria-label="t('common.name')" :ui="fieldClass(!!accountFieldError('name', row.name))" @update:model-value="update(row.id, { name: String($event) })" />
              </UTooltip>
            </td>
            <td class="py-0.5 pr-3">
              <UTooltip :text="accountFieldError('username', row.username) ? t(accountFieldError('username', row.username)!) : undefined" :disabled="!accountFieldError('username', row.username)">
                <div class="flex h-8 w-full items-center">
                  <UInput :model-value="row.username" variant="none" :placeholder="t('accounts.username')" :aria-label="t('accounts.username')" class="min-w-0 flex-1" :ui="fieldClass(!!accountFieldError('username', row.username))" @update:model-value="update(row.id, { username: String($event) })" />
                  <span class="px-1 text-muted">@</span>
                  <USelect :model-value="row.domainId || defaultDomainId" :items="domainItems" variant="none" :aria-label="t('accounts.domain')" class="w-auto max-w-[55%] shrink-0" :ui="{ base: 'px-0' }" @update:model-value="update(row.id, { domainId: String($event) })" />
                </div>
              </UTooltip>
              <p v-if="row.error" role="alert" class="pt-0.5 text-xs text-error">{{ row.error }}</p>
            </td>
            <td v-if="needsPassword" class="py-0.5 pr-3">
              <UTooltip :text="accountFieldError('password', row.password) ? t(accountFieldError('password', row.password)!) : undefined" :disabled="!accountFieldError('password', row.password)">
                <UInput :model-value="row.password" type="password" variant="none" placeholder="…" autocomplete="new-password" :aria-label="t('auth.password')" :ui="fieldClass(!!accountFieldError('password', row.password))" @update:model-value="update(row.id, { password: String($event) })" />
              </UTooltip>
            </td>
            <td class="py-0.5 pr-3">
              <UTooltip :text="accountFieldError('email', row.resetEmail) ? t(accountFieldError('email', row.resetEmail)!) : undefined" :disabled="!accountFieldError('email', row.resetEmail)">
                <UInput :model-value="row.resetEmail" type="email" variant="none" placeholder="…" :aria-label="t('oidc.setupCreated.personalEmail')" :ui="fieldClass(!!accountFieldError('email', row.resetEmail))" @update:model-value="update(row.id, { resetEmail: String($event) })" />
              </UTooltip>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="flex items-center justify-between gap-4">
      <div>
        <UButton v-if="selected.size > 0" color="error" variant="link" size="sm" icon="i-lucide-trash-2" :label="t('accounts.bulkRemoveSelected')" @click="removeSelected" />
      </div>
      <div class="flex items-center gap-1">
        <UButton variant="link" size="sm" icon="i-lucide-plus" :label="t('accounts.bulkAddRow')" @click="rows = [...rows, emptyAccountDraft(defaultDomainId)]" />
        <input ref="fileInput" type="file" accept=".csv,text/csv,text/plain" class="hidden" :aria-label="t('accounts.bulkImportCsv')" @change="importCsv">
        <UTooltip :text="t(needsPassword ? 'accounts.bulkImportCsvHint' : 'accounts.bulkImportCsvHintOptional')">
          <UButton variant="link" size="sm" class="pr-0.5" :label="t('accounts.bulkImportCsv')" @click="fileInput?.click()" />
        </UTooltip>
        <UTooltip :text="t('accounts.bulkTemplateHint')">
          <UButton variant="link" size="sm" class="pl-0.5" :label="t('accounts.bulkTemplate')" @click="downloadTemplate" />
        </UTooltip>
      </div>
    </div>
  </div>
</template>

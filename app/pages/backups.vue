<script setup lang="ts">
// Ported from legacy/src/app/(admin)/backups/page.tsx; history table restyled as upstream's d253dbf.
import type { TableColumn } from '@nuxt/ui'
import type { BackupItem, BackupSettings } from '~/types/admin/system/misc'
import { WEEKDAYS, backupStatusColor, downloadBackup, fetchBackups, formatBackupSize, removeBackup, saveBackupSettings, startBackup } from '~/utils/admin/system/backups'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

const { t } = useLanguage()
useHead({ title: () => t('backups.title') })

const { data, status, error: loadError, refresh } = useAsyncData('admin-backups', fetchBackups)
const historyColumns = computed<TableColumn<BackupItem>[]>(() => [
  { id: 'file', header: t('backups.col.file'), meta: { class: { td: 'w-full max-w-0' } } },
  { id: 'status', header: t('backups.col.status') },
  { id: 'size', header: t('backups.col.size'), cell: ({ row }) => formatBackupSize(row.original.size), meta: { class: { td: 'whitespace-nowrap text-muted' } } },
  { id: 'created', header: t('backups.col.created'), meta: { class: { td: 'whitespace-nowrap text-muted' } } },
  { id: 'actions', header: () => h('span', { class: 'sr-only' }, t('backups.col.actions')) },
])

const settings = ref<BackupSettings | null>(null)
let savedSettings: BackupSettings | null = null
watch(() => data.value?.settings, (value) => {
  if (value && !settings.value) {
    savedSettings = value
    settings.value = { ...value }
  }
}, { immediate: true })

// Poll while a backup is queued or running, as upstream's refetchInterval did.
const busy = computed(() => data.value?.backups.some(backup => backup.status === 'queued' || backup.status === 'running') ?? false)
let poll: ReturnType<typeof setInterval> | undefined
watch(busy, (value) => {
  clearInterval(poll)
  if (value) poll = setInterval(() => void refresh(), 5000)
}, { immediate: true })
onBeforeUnmount(() => clearInterval(poll))

const error = ref<string | null>(null)
const pending = reactive({ settings: false, autoSave: false, run: false, delete: false, download: false })
const settingsOpen = ref(false)
const settingsError = ref<string | null>(null)
const restoreInput = ref<HTMLInputElement | null>(null)
const restoreFile = ref<File | null>(null)

const configuration = computed(() => data.value?.configuration)
const sections = computed(() => (data.value?.sections ?? []).map(section => ({ ...section, label: section.name || t('backups.other') })))
const backupConfigured = computed(() => configuration.value?.configured === true)
const frequencyItems = computed(() => [
  { label: t('backups.daily'), value: 'daily' },
  { label: t('backups.weekly'), value: 'weekly' },
  { label: t('backups.monthly'), value: 'monthly' },
])
const weekdayItems = computed(() => WEEKDAYS.map(day => ({ label: t(day.labelKey), value: day.value as number })))

async function run<T>(key: keyof typeof pending, action: () => Promise<T>, fallback: string): Promise<T | undefined> {
  pending[key] = true
  error.value = null
  try {
    return await action()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : fallback
  } finally {
    pending[key] = false
  }
}

/** Saves immediately and rolls back to the last saved settings on failure. */
async function autoSave(next: BackupSettings) {
  settings.value = next
  pending.autoSave = true
  error.value = null
  try {
    await saveBackupSettings(next)
    savedSettings = next
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t('backups.operationFailed')
    if (savedSettings) settings.value = { ...savedSettings }
  } finally {
    pending.autoSave = false
  }
}

function setFrequency(scheduleType: BackupSettings['scheduleType']) {
  if (!settings.value) return
  void autoSave({ ...settings.value, scheduleType, scheduleValue: scheduleType === 'daily' ? null : 1 })
}

function commitNumber(field: 'scheduleValue' | 'retentionDays', min: number, max: number, fallback: number) {
  if (!settings.value) return
  const value = settings.value[field]
  if (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max) void autoSave(settings.value)
  else settings.value = { ...settings.value, [field]: savedSettings?.[field] ?? fallback }
}

async function saveTables() {
  if (!settings.value) return
  pending.settings = true
  settingsError.value = null
  try {
    await saveBackupSettings(settings.value)
    savedSettings = settings.value
    settingsOpen.value = false
    await refresh()
  } catch (cause) {
    settingsError.value = cause instanceof Error ? cause.message : t('backups.saveSettingsFailed')
  } finally {
    pending.settings = false
  }
}

function toggleGroup(id: BackupSettings['excludedTableGroups'][number], checked: boolean) {
  if (!settings.value) return
  const excluded = settings.value.excludedTableGroups
  settings.value = { ...settings.value, excludedTableGroups: checked ? excluded.filter(item => item !== id) : [...excluded, id] }
}

function pickRestore(event: Event) {
  const input = event.target as HTMLInputElement
  restoreFile.value = input.files?.[0] ?? null
  input.value = ''
}

const menu = computed(() => [[
  { label: t('backups.restore'), icon: 'i-lucide-upload', onSelect: () => restoreInput.value?.click() },
  { label: t('backups.settings'), icon: 'i-lucide-settings', disabled: !settings.value || pending.autoSave, onSelect: () => { settingsOpen.value = true } },
]])

async function runBackup() {
  await run('run', startBackup, t('backups.operationFailed'))
  await refresh()
}

async function deleteBackup(backup: BackupItem) {
  await run('delete', () => removeBackup(backup.id), t('backups.operationFailed'))
  await refresh()
}
</script>

<template>
  <AdminSystemPage id="backups" :title="t('backups.title')" :description="t('backups.description')">
    <template #actions>
      <input ref="restoreInput" type="file" accept="application/json,.json" class="hidden" @change="pickRestore">
      <UButton icon="i-lucide-play" :loading="pending.run" :disabled="!backupConfigured" :label="pending.run ? t('backups.starting') : t('backups.backUp')" @click="runBackup" />
      <UDropdownMenu :items="menu" :content="{ align: 'end' }">
        <UButton color="neutral" variant="outline" icon="i-lucide-ellipsis-vertical" :aria-label="t('backups.actions')" />
      </UDropdownMenu>
    </template>

    <UAlert v-if="error || loadError" color="error" variant="subtle" :description="error ?? loadError?.message ?? t('backups.operationFailed')" />

    <UAlert
      v-if="configuration && !configuration.configured"
      color="warning"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      :title="t('backups.setupTitle')"
      :description="t('backups.setupDescription')"
    >
      <template #actions>
        <UBadge v-for="item in configuration.missing" :key="item" color="warning" variant="outline" :label="item" />
        <UButton size="sm" color="warning" variant="outline" icon="i-lucide-refresh-cw" :loading="status === 'pending'" :label="t('backups.checkAgain')" @click="refresh()" />
      </template>
    </UAlert>

    <!-- Section headings sit above their boxes, as upstream restyled them (d253dbf). -->
    <section class="space-y-4" data-setting-section>
      <div>
        <h2 class="font-semibold text-highlighted">
          {{ t('backups.automatic') }}
        </h2>
        <p class="mt-1 text-sm text-muted">
          {{ t('backups.scheduleNote') }}
        </p>
      </div>
      <UCard>
        <div v-if="settings" class="space-y-5">
        <UFormField :label="t('backups.enableAutomatic')" orientation="horizontal" class="items-center">
          <USwitch :model-value="settings.enabled" :disabled="pending.autoSave" @update:model-value="enabled => settings && autoSave({ ...settings, enabled })" />
        </UFormField>
        <template v-if="settings.enabled">
          <div class="grid gap-4">
            <div class="flex items-center justify-between gap-4">
              <span class="flex-1 text-sm font-medium">{{ t('backups.frequency') }}</span>
              <USelect :model-value="settings.scheduleType" :items="frequencyItems" :disabled="pending.autoSave" :aria-label="t('backups.frequency')" class="w-1/2 max-w-52 shrink-0" @update:model-value="value => setFrequency(value as BackupSettings['scheduleType'])" />
            </div>
            <div v-if="settings.scheduleType === 'weekly'" class="flex items-center justify-between gap-4">
              <span class="text-sm font-medium">{{ t('backups.dayOfWeek') }}</span>
              <USelect :model-value="settings.scheduleValue ?? 1" :items="weekdayItems" :disabled="pending.autoSave" :aria-label="t('backups.dayOfWeek')" class="w-1/2 max-w-52 shrink-0" @update:model-value="value => settings && autoSave({ ...settings, scheduleValue: Number(value) })" />
            </div>
            <div v-if="settings.scheduleType === 'monthly'" class="flex items-center justify-between gap-4">
              <span class="text-sm font-medium">{{ t('backups.dayOfMonth') }}</span>
              <UInputNumber v-model="settings.scheduleValue" :min="1" :max="28" :disabled="pending.autoSave" :aria-label="t('backups.dayOfMonth')" class="w-1/2 max-w-52 shrink-0" @blur="commitNumber('scheduleValue', 1, 28, 1)" />
            </div>
          </div>
          <div class="grid gap-4 border-t border-default pt-5">
            <div class="flex items-center justify-between gap-4">
              <span class="text-sm font-medium">{{ t('backups.deleteOld') }}</span>
              <USwitch :model-value="settings.retentionEnabled" :disabled="pending.autoSave" :aria-label="t('backups.deleteOld')" @update:model-value="retentionEnabled => settings && autoSave({ ...settings, retentionEnabled })" />
            </div>
            <div class="flex items-center justify-between gap-4">
              <span class="text-sm font-medium">{{ t('backups.deleteOlderThan') }}</span>
              <UInputNumber
                v-model="settings.retentionDays"
                :min="1"
                :max="3650"
                :disabled="!settings.retentionEnabled || pending.autoSave"
                :aria-label="t('backups.deleteOlderThan')"
                :format-options="{ style: 'unit', unit: 'day', unitDisplay: 'long' }"
                class="w-1/2 max-w-52 shrink-0"
                @blur="commitNumber('retentionDays', 1, 3650, 30)"
              />
            </div>
          </div>
        </template>
        </div>
      </UCard>
    </section>

    <section class="space-y-4" data-setting-section>
      <h2 class="font-semibold text-highlighted">
        {{ t('backups.history') }}
      </h2>
      <UTable
        :data="data?.backups ?? []"
        :columns="historyColumns"
        :loading="status === 'pending' && !data"
        :empty="t('backups.none')"
        :caption="t('backups.history')"
        :ui="{ base: 'w-full min-w-[720px]', tr: 'group' }"
      >
        <template #file-cell="{ row }">
          <p class="truncate font-medium text-highlighted">
            {{ row.original.filename ?? row.original.id }}
          </p>
          <p class="truncate text-xs text-muted">
            {{ row.original.trigger === 'manual' ? t('backups.manual') : t('backups.scheduled') }}{{ row.original.error ? `: ${row.original.error}` : '' }}
          </p>
        </template>
        <template #status-cell="{ row }">
          <UBadge :color="backupStatusColor(row.original.status)" variant="subtle" :label="t(`backups.status.${row.original.status}`)" />
        </template>
        <template #created-cell="{ row }">
          <AppTableDate :value="row.original.createdAt" />
        </template>
        <template #actions-cell="{ row }">
          <div class="-my-2 flex justify-end gap-1 pointer-fine:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
            <UTooltip :text="t('backups.download')">
              <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-download" :aria-label="`${t('backups.download')} ${row.original.filename ?? row.original.id}`" :disabled="row.original.status !== 'completed' || pending.download" @click="run('download', () => downloadBackup(row.original), t('backups.operationFailed'))" />
            </UTooltip>
            <UTooltip :text="t('backups.delete')">
              <UButton color="error" variant="ghost" size="sm" icon="i-lucide-trash-2" :aria-label="`${t('backups.delete')} ${row.original.filename ?? row.original.id}`" :disabled="pending.delete || row.original.status === 'queued' || row.original.status === 'running'" @click="deleteBackup(row.original)" />
            </UTooltip>
          </div>
        </template>
      </UTable>
    </section>

    <UModal v-model:open="settingsOpen" :title="t('backups.tablesTitle')" :description="t('backups.tablesDescription')" scrollable>
      <template #body>
        <div v-if="settings" class="space-y-5">
          <div class="flex items-start justify-between gap-4">
            <div class="min-w-0">
              <p class="text-sm font-medium text-highlighted">
                {{ t('backups.system') }}
              </p>
              <p class="mt-1 text-xs text-muted">
                {{ t('backups.systemNote') }}
              </p>
            </div>
            <USwitch :model-value="true" disabled :aria-label="t('backups.backUpGroup', { group: t('backups.system') })" />
          </div>
          <div class="space-y-3">
            <p class="text-sm font-medium text-highlighted">
              {{ t('backups.apps') }}
            </p>
            <div v-for="section in sections" :key="section.id" class="flex items-center justify-between gap-4">
              <p class="min-w-0 text-sm">
                {{ section.label }}
              </p>
              <USwitch
                :model-value="section.required || !settings.excludedTableGroups.includes(section.id)"
                :disabled="section.required"
                :aria-label="t('backups.backUpGroup', { group: section.label })"
                @update:model-value="value => toggleGroup(section.id, value)"
              />
            </div>
          </div>
          <UAlert v-if="settingsError" role="alert" color="error" variant="subtle" :title="settingsError" />
          <UButton icon="i-lucide-save" :loading="pending.settings" :label="pending.settings ? t('common.saving') : t('backups.saveSettings')" @click="saveTables" />
        </div>
      </template>
    </UModal>

    <BackupsRestoreDialog v-if="restoreFile" :file="restoreFile" @close="restoreFile = null" />
  </AdminSystemPage>
</template>

<script setup lang="ts">
// Shows what restoring a backup file would do, asks about every conflict, and only then restores.
// Ported from upstream's src/components/backups/restore-dialog.tsx (0.6.0).
import type { PreviewOptionId, RestorePreview } from '#lib/backups/preview'
import { confirmDestructive } from '~/utils/confirm-dialog'
import { apiErrorMessage } from '~/utils/auth-client'
import { previewRestore, restoreBackup } from '~/utils/admin/system/backups'

const props = defineProps<{ file: File }>()
const emit = defineEmits<{ close: [] }>()

const { t } = useLanguage()
const preview = ref<RestorePreview | null>(null)
const error = ref<string | null>(null)
const busy = ref(false)
// USelect cannot hold an empty value, so "everything" is its own item.
const EVERYTHING = '*'
const scope = ref(EVERYTHING)
const onlyApp = computed(() => (scope.value === EVERYTHING ? '' : scope.value))
const backupStates = ref<string[]>([])
const done = ref<string[] | null>(null)

onMounted(async () => {
  try {
    preview.value = await previewRestore(props.file)
    if (preview.value.scopeApp) scope.value = preview.value.scopeApp
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('backups.operationFailed'))
  }
})

const conflicts = computed(() => (preview.value?.conflicts ?? []).filter(conflict => !onlyApp.value || !conflict.appId || conflict.appId === onlyApp.value))
const scopeItems = computed(() => [
  { value: EVERYTHING, label: t('backups.preview.everything') },
  ...(preview.value?.apps ?? []).filter(app => app.action === 'restore').map(app => ({ value: app.id, label: app.name })),
])
const onOff = (value: boolean) => (value ? t('backups.preview.on') : t('backups.preview.off'))

function badgeOf(app: RestorePreview['apps'][number]) {
  if (onlyApp.value && onlyApp.value !== app.id) return { color: 'neutral' as const, label: t('backups.preview.untouched') }
  return app.action === 'restore'
    ? { color: 'success' as const, label: t('backups.preview.willRestore') }
    : { color: 'warning' as const, label: app.reason ?? t('backups.preview.willSkip') }
}

function toggleState(id: string, checked: boolean | 'indeterminate') {
  backupStates.value = checked === true ? [...backupStates.value, id] : backupStates.value.filter(item => item !== id)
}

async function run(decisions: Record<string, PreviewOptionId>) {
  if (!preview.value || !(await confirmDestructive(onlyApp.value ? t('backups.restoreAppConfirm') : t('backups.restoreConfirm')))) return
  busy.value = true
  error.value = null
  try {
    const result = await restoreBackup(props.file, { token: preview.value.token, decisions, useBackupStates: backupStates.value, onlyApp: onlyApp.value || null })
    // A full restore replaced the sessions too: sign in again. One app's restore leaves them.
    if (!onlyApp.value) return window.location.assign('/login')
    done.value = result.missingFiles
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('backups.operationFailed'))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UModal open :title="t('backups.preview.title')" :description="t('backups.preview.description')" :dismissible="!busy" @update:open="open => !open && !busy && emit('close')">
    <template #body>
      <div class="space-y-4">
        <UAlert v-if="error" color="error" variant="subtle" :description="error" role="alert" />
        <div v-if="!preview && !error" class="flex justify-center py-6">
          <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin text-muted" />
        </div>
        <template v-if="done">
          <UAlert color="success" variant="subtle" :description="t('backups.preview.appRestored')" />
          <UAlert v-if="done.length" color="warning" variant="subtle" :description="t('backups.preview.missingFiles', { count: done.length })" />
          <div class="flex justify-end">
            <UButton :label="t('conflicts.close')" @click="emit('close')" />
          </div>
        </template>
        <template v-else-if="preview">
          <p class="text-sm text-muted">
            {{ preview.header ? t('backups.preview.madeOn', { version: preview.header.mailflare, date: new Date(preview.createdAt).toLocaleString() }) : t('backups.preview.versionsUnknown') }}
          </p>
          <ul class="space-y-1">
            <li v-for="app in preview.apps" :key="app.id" class="flex items-center justify-between gap-2 text-sm">
              <span>{{ app.name }}<template v-if="app.rows"> ({{ app.rows }})</template></span>
              <UBadge variant="subtle" :color="badgeOf(app).color" :label="badgeOf(app).label" />
            </li>
          </ul>
          <UFormField :label="t('backups.preview.scope')">
            <USelect v-model="scope" :items="scopeItems" :disabled="!!preview.scopeApp" class="w-full" />
          </UFormField>
          <div v-if="preview.stateChanges.length && !onlyApp" class="space-y-2">
            <p class="text-sm font-medium">
              {{ t('backups.preview.states') }}
            </p>
            <UCheckbox
              v-for="change in preview.stateChanges"
              :key="change.id"
              :model-value="backupStates.includes(change.id)"
              :label="t('backups.preview.stateLine', { id: change.id, backup: onOff(change.backup), current: onOff(change.current) })"
              @update:model-value="checked => toggleState(change.id, checked)"
            />
          </div>
          <ConflictsScreen :conflicts="conflicts" :confirm-label="t('backups.preview.restoreNow')" :busy="busy" @confirm="run" @cancel="emit('close')" />
        </template>
      </div>
    </template>
  </UModal>
</template>

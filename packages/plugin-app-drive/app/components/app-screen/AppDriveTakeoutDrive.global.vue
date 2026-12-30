<script setup lang="ts">
// The Drive files found in the picked Takeout zips: which folder to take, where to put it, Import, Stop
// and the results. Shown on Settings > Import through AppPluginSlot, so a build without Drive has none.
// Ported from upstream's src/components/settings/takeout-drive-card.tsx.
import { formatDriveSize } from '#lib/drive/utils'
import type { DriveScan } from '#lib/import/takeout-data-types'
import type { DrivePostResult, DriveRunProgress, DriveRunSummary } from '#lib/import/takeout-drive-types'
import { parseRetryAfter } from '#lib/import/takeout-calendar-utils'
import { importDriveFiles, MAX_CONSECUTIVE_FAILURES } from '#lib/import/takeout-drive-utils'
import type { DriveStorage } from '~/types/settings/takeout-cards'
import { canStartDrive, defaultDriveRoot, driveTone, folderOptions, freeStorage, isLargeImport, newFolderName, topFolders } from '~/utils/settings/mail/takeout-drive-card'
import { useLeaveGuard } from '~/utils/settings/mail/takeout-run'
import { uploadDriveSource } from '../../utils/drive/drive-upload'

const props = defineProps<{ drive: DriveScan }>()
const { t } = useLanguage()

const post = async (path: '/api/drive/import/folders' | '/api/drive/import/files', body: unknown, signal?: AbortSignal): Promise<DrivePostResult> => {
  const response = await authFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  return { status: response.status, data: (await response.json().catch(() => ({ error: `HTTP ${response.status}` }))) as DrivePostResult['data'], retryAfterMs: parseRetryAfter(response.headers.get('Retry-After')) }
}

// The parent remounts this card for every scan, so the defaults are only needed once.
const rootKey = ref(defaultDriveRoot(props.drive.roots))
// Of a large import: only the files below this folder at the top of the Takeout folder ("" is all of it).
const ALL = '__all__'
const only = ref(ALL)
const into = ref('new')
const folders = ref<{ id: string, label: string }[]>([])
const storage = ref<DriveStorage | null>(null)
const progress = ref<DriveRunProgress | null>(null)
const summary = ref<DriveRunSummary | null>(null)
const error = ref<string | null>(null)
const announce = ref('')
const running = computed(() => progress.value !== null)
const controller = useLeaveGuard(running)
const todayName = newFolderName(new Date())

onMounted(async () => {
  try {
    const [items, list] = await Promise.all([authFetch('/api/drive/items'), authFetch('/api/drive/folders')])
    if (items.ok) {
      const data = await items.json() as { storageUsed?: number, storageLimit?: number | null }
      storage.value = { used: data.storageUsed, limit: data.storageLimit ?? null }
    }
    if (list.ok) {
      const data = await list.json() as { folders?: { id: string, name: string, parentId: string | null }[] }
      folders.value = folderOptions(data.folders ?? [])
    }
  } catch { /* The card works without them: the server still enforces the limit. */ }
})

watch(rootKey, () => { only.value = ALL })

const chosenRoot = computed(() => props.drive.roots.find(root => root.key === rootKey.value))
const rootFiles = computed(() => props.drive.files.filter(file => file.rootKey === rootKey.value))
const folderChoices = computed(() => topFolders(rootFiles.value))
const onlyFolder = computed(() => only.value === ALL ? '' : only.value)
const files = computed(() => onlyFolder.value ? rootFiles.value.filter(file => file.segments.length > 1 && file.segments[0] === onlyFolder.value) : rootFiles.value)
const dirs = computed(() => props.drive.dirs.filter(dir => dir.rootKey === rootKey.value && (!onlyFolder.value || dir.segments[0] === onlyFolder.value)))
const bytes = computed(() => files.value.reduce((total, file) => total + file.size, 0))
const free = computed(() => freeStorage(storage.value?.used, storage.value?.limit))
const unusable = computed(() => props.drive.rejectedCount + props.drive.skipped.symlinks + props.drive.skipped.encrypted)
const canStart = computed(() => canStartDrive(files.value.length, running.value, chosenRoot.value))

const rootItems = computed(() => props.drive.roots.map(root => ({ value: root.key, label: t('importPage.takeoutDriveRootOption', { name: root.label, files: root.files, size: formatDriveSize(root.bytes) }) })))
const onlyItems = computed(() => [
  { value: ALL, label: t('importPage.takeoutDriveOnlyAll') },
  ...folderChoices.value.map(folder => ({ value: folder.name, label: t('importPage.takeoutDriveOnlyOption', { name: folder.name, files: folder.files }) }))
])
const intoItems = computed(() => [
  { value: 'new', label: t('importPage.takeoutDriveIntoNew', { name: todayName }) },
  { value: 'root', label: t('importPage.takeoutDriveIntoRoot') },
  ...folders.value.map(folder => ({ value: folder.id, label: folder.label }))
])

async function start() {
  if (!canStart.value) return
  error.value = null
  summary.value = null
  const run = new AbortController()
  controller.value = run
  progress.value = { done: 0, total: files.value.length, current: '', percent: 0 }
  announce.value = t('importPage.takeoutDriveStarted', { total: files.value.length })
  let failed = false
  let result: DriveRunSummary | null = null
  try {
    result = await importDriveFiles(files.value, dirs.value, { parentId: into.value === 'new' || into.value === 'root' ? null : into.value, newFolderName: into.value === 'new' ? todayName : null }, {
      post,
      upload: uploadDriveSource,
      signal: run.signal,
      onProgress: (next) => { progress.value = next }
    })
    summary.value = result
  } catch (caught) {
    failed = true
    if (!run.signal.aborted) error.value = caught instanceof Error ? caught.message : String(caught)
  } finally {
    announce.value = failed && !run.signal.aborted
      ? ''
      : t(result?.storageFull ? 'importPage.takeoutDriveStorageFull' : result?.stoppedAfterFailures ? 'importPage.takeoutDriveFailuresStopped' : run.signal.aborted || result?.aborted ? 'importPage.takeoutStopped' : 'importPage.takeoutDataFinished', { count: MAX_CONSECUTIVE_FAILURES })
    controller.value = null
    progress.value = null
  }
}

const percent = computed(() => {
  const value = progress.value
  if (!value || value.total === 0) return 0
  return Math.min(100, Math.round(((value.done + value.percent / 100) / value.total) * 100))
})
const progressText = computed(() => progress.value ? t('importPage.takeoutDriveProgress', { done: progress.value.done, total: progress.value.total }) : '')
</script>

<template>
  <form class="space-y-4" @submit.prevent="start">
    <fieldset class="space-y-3" :disabled="running">
      <legend class="text-sm font-medium text-highlighted">{{ t('importPage.takeoutDataDrive') }}</legend>
      <UFormField v-if="drive.roots.length > 1" :label="t('importPage.takeoutDriveRoot')" name="takeout-drive-root">
        <USelect id="takeout-drive-root" v-model="rootKey" :items="rootItems" :placeholder="t('importPage.takeoutDriveRootChoose')" />
      </UFormField>
      <UFormField v-if="rootKey !== '' && isLargeImport(rootFiles.length) && folderChoices.length > 1" :label="t('importPage.takeoutDriveOnly')" name="takeout-drive-only">
        <USelect id="takeout-drive-only" v-model="only" :items="onlyItems" />
      </UFormField>
      <p v-if="rootKey !== ''" class="text-sm text-default">{{ t('importPage.takeoutDriveFiles', { files: files.length, size: formatDriveSize(bytes) }) }}</p>
      <UAlert v-if="rootKey !== '' && isLargeImport(files.length)" role="status" color="warning" variant="subtle" :description="t('importPage.takeoutDriveLarge', { count: files.length })" />
      <UFormField :label="t('importPage.takeoutDriveInto')" name="takeout-drive-into">
        <USelect id="takeout-drive-into" v-model="into" :items="intoItems" />
      </UFormField>
      <UAlert v-if="free !== null && rootKey !== '' && bytes > free" role="status" color="warning" variant="subtle" :description="t('importPage.takeoutDriveStorageWarning', { size: formatDriveSize(bytes), free: formatDriveSize(free) })" />
      <UAlert v-if="chosenRoot?.tooMany" role="status" color="warning" variant="subtle" :description="t('importPage.takeoutDriveTooMany', { count: chosenRoot.files })" />
      <p v-if="unusable > 0" class="text-xs text-muted">{{ t('importPage.takeoutDriveUnusable', { count: unusable }) }}</p>
      <p class="text-xs text-muted">{{ t('importPage.takeoutDriveNote') }} {{ t('importPage.takeoutDriveNoteInfo') }}</p>
    </fieldset>
    <p class="text-xs text-muted">{{ t('importPage.takeoutKeepOpen') }}</p>
    <div class="flex flex-wrap gap-2">
      <UButton
        type="submit"
        icon="i-lucide-upload"
        :disabled="!canStart"
        :aria-describedby="rootKey === '' ? 'takeout-drive-choose' : undefined"
        :label="running ? t('import.importing') : t('importPage.takeoutStart')"
      />
      <UButton v-if="running" type="button" color="neutral" variant="outline" :label="t('importPage.takeoutStop')" @click="controller?.abort()" />
    </div>
    <p v-if="rootKey === '' && !running" id="takeout-drive-choose" class="text-xs text-muted">{{ t('importPage.takeoutDriveChooseFirst') }}</p>
    <p class="sr-only" role="status">{{ announce }}</p>
    <SettingsMailTakeoutProgress v-if="progress" :label="progress.current || t('importPage.takeoutDataDrive')" :count="progressText" :percent="percent" />
    <SettingsMailTakeoutResults v-if="summary" :tone="driveTone(summary)">
      <div class="space-y-1">
        <p v-if="summary.aborted" class="text-xs">{{ t('importPage.takeoutStopped') }}</p>
        <p v-if="summary.storageFull" class="text-xs font-medium">{{ t('importPage.takeoutDriveStorageFull') }}</p>
        <p v-if="summary.stoppedAfterFailures" class="text-xs font-medium">{{ t('importPage.takeoutDriveFailuresStopped', { count: MAX_CONSECUTIVE_FAILURES }) }}</p>
        <p>{{ t('importPage.takeoutDriveCounts', { imported: summary.imported, skipped: summary.skipped, failed: summary.failed }) }}</p>
        <p v-if="summary.tooDeep > 0" class="text-xs">{{ t('importPage.takeoutDriveTooDeep', { count: summary.tooDeep }) }}</p>
        <ul v-if="summary.errors.length > 0" class="list-disc space-y-0.5 pl-5 text-xs font-medium">
          <li v-for="(item, index) in summary.errors" :key="index" class="break-words">{{ item }}</li>
        </ul>
      </div>
    </SettingsMailTakeoutResults>
    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />
  </form>
</template>

<script setup lang="ts">
// Import Google Calendar, Contacts and Drive from a Takeout export. The files are read in the browser;
// only parsed events and contacts, and the Drive files themselves, are uploaded. Ported from upstream's
// src/components/settings/takeout-data-import.tsx.
import type { TakeoutScan } from '#lib/import/takeout-data-types'
import { scanTakeoutData } from '#lib/import/takeout-data-utils'
import { isZipSupported } from '#lib/import/zip-utils'
import type { TranslationKey } from '#lib/i18n/types'

const { t } = useLanguage()
// The server answers 403 when an admin switched Calendar or Drive off; say so up front instead of after a scan.
const user = useCurrentUser()
const calendarOff = computed(() => user.value?.calendarEnabled === false)
const driveOff = computed(() => user.value?.driveEnabled === false)
const files = ref<File[]>([])
const scan = shallowRef<TakeoutScan | null>(null)
const scanning = ref(false)
const scanId = ref(0)
const error = ref<string | null>(null)
const hasDrive = (value: TakeoutScan) => value.drive.files.length > 0

watch(files, async (picked) => {
  scan.value = null
  error.value = null
  if (picked.length === 0) return
  if (!isZipSupported() && picked.some(file => /\.zip$/i.test(file.name))) {
    error.value = t('importPage.takeoutDataUnsupported')
    return
  }
  scanning.value = true
  try {
    scan.value = await scanTakeoutData(picked)
    scanId.value += 1
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  } finally {
    scanning.value = false
  }
})

const notices = computed(() => {
  const value = scan.value
  if (!value) return []
  const list: { key: TranslationKey, files: string[] }[] = [
    { key: 'importPage.takeoutDataTooLarge', files: value.tooLarge },
    { key: 'importPage.takeoutDataUnreadable', files: value.unreadable },
    { key: 'importPage.takeoutDataIgnored', files: value.ignored }
  ]
  return list.filter(item => item.files.length > 0)
})
</script>

<template>
  <div class="space-y-4">
    <UFormField :label="t('importPage.takeoutFiles')" :help="`${t('importPage.takeoutDataHint')} ${t('importPage.takeoutDataHintInfo')}`" name="takeout-data-files">
      <UFileUpload
        id="takeout-data-files"
        v-model="files"
        multiple
        accept=".zip,.ics,.vcf,.csv,application/zip,text/calendar,text/vcard,text/csv"
        :label="t('import.filesLabel')"
        layout="list"
        class="w-full"
      />
    </UFormField>
    <UAlert v-if="calendarOff && (!scan || scan.calendars.length > 0)" role="status" color="warning" variant="subtle" :description="t('importPage.takeoutDataCalendarOff')" />
    <UAlert v-if="driveOff && (!scan || hasDrive(scan))" role="status" color="warning" variant="subtle" :description="t('importPage.takeoutDriveOff')" />
    <p v-if="scanning" class="text-xs text-muted" aria-live="polite">{{ t('importPage.preparing') }}</p>
    <template v-if="scan">
      <UAlert v-for="item in notices" :key="item.key" color="warning" variant="subtle" :description="t(item.key, { files: item.files.join(', ') })" />
      <SettingsMailTakeoutCalendarCard v-if="scan.calendars.length > 0 && !calendarOff" :key="`calendar-${scanId}`" :sources="scan.calendars" />
      <SettingsMailTakeoutContactsCard v-if="scan.contacts.length > 0" :key="`contacts-${scanId}`" :sources="scan.contacts" />
      <AppScreen v-if="hasDrive(scan) && !driveOff" :key="`drive-${scanId}`" app="app-drive" name="takeout-drive" :drive="scan.drive" />
      <UAlert
        v-if="scan.calendars.length === 0 && scan.contacts.length === 0 && !hasDrive(scan)"
        color="neutral"
        variant="subtle"
        :description="t('importPage.takeoutDataNothing')"
      />
    </template>
    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />
  </div>
</template>

<script setup lang="ts">
// Ported from legacy/src/app/(admin)/general/page.tsx. A switch saves as soon as it changes; a number
// box saves when it loses focus. Attachments moved to Email's own General screen
// (/admin/apps/app-email/general), as upstream does. Drive and calendar sync stay here too, as upstream keeps
// them, and are also on Drive's, Calendar's and Contacts' own General screens.
import type { GeneralSettings } from '~/types/admin/system/misc'
import { loadGeneralSettings, saveGeneralSettings } from '~/utils/admin/system/settings'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

const { t } = useLanguage()
const toast = useToast()
useHead({ title: () => t('general.title') })

const unlimited = ref(true)
const limitText = ref('10')
const davEnabled = ref(false)
const davContactsEnabled = ref(false)

type Saved = Pick<GeneralSettings, 'driveStorageLimitGb' | 'davEnabled' | 'davContactsEnabled'>
let savedKey = ''
let saveChain: Promise<void> = Promise.resolve()

const { data: settings, error: loadError } = useAsyncData('admin-general-settings', loadGeneralSettings)
const loaded = computed(() => Boolean(settings.value))
watch(settings, (value) => {
  if (!value) return
  savedKey = JSON.stringify({
    driveStorageLimitGb: value.driveStorageLimitGb,
    davEnabled: value.davEnabled,
    davContactsEnabled: value.davContactsEnabled,
  } satisfies Saved)
  unlimited.value = value.driveStorageLimitGb === null
  if (value.driveStorageLimitGb !== null) limitText.value = String(value.driveStorageLimitGb)
  davEnabled.value = value.davEnabled === true
  davContactsEnabled.value = value.davContactsEnabled === true
}, { immediate: true })
watch(loadError, (error) => {
  if (error) toast.add({ title: error.message || t('general.loadFailed'), color: 'error' })
})

const toNumber = (text: string) => (String(text).trim() === '' ? Number.NaN : Number(text))

/** A box left empty becomes 0 when it loses focus, never while typing; returns the value to save. */
const boxes = { limitText }
function fillEmpty(box: keyof typeof boxes) {
  const text = boxes[box]
  if (String(text.value).trim() === '') text.value = '0'
  return Number(text.value)
}

function current(): Saved {
  return {
    driveStorageLimitGb: unlimited.value ? null : toNumber(limitText.value),
    davEnabled: davEnabled.value,
    davContactsEnabled: davContactsEnabled.value,
  }
}

function persist(overrides: Partial<Saved> = {}) {
  const next = { ...current(), ...overrides }
  const valid = (next.driveStorageLimitGb === null || next.driveStorageLimitGb > 0)
  const key = JSON.stringify(next)
  if (!loaded.value || !valid || key === savedKey) return
  // `savedKey` is what the server will hold once every queued save lands, so flipping back at once still saves.
  const previous = savedKey
  savedKey = key
  // Saves run one after another so an older response can never overwrite a newer change.
  saveChain = saveChain.then(() => saveGeneralSettings(next)).then(() => {
    toast.add({ id: 'general-settings', title: t('general.saved'), color: 'success' })
  }).catch((error) => {
    if (savedKey === key) savedKey = previous
    toast.add({ id: 'general-settings', title: error instanceof Error ? error.message : t('general.saveFailed'), color: 'error' })
  })
}

function onUnlimited(checked: boolean) {
  unlimited.value = checked
  persist({ driveStorageLimitGb: checked ? null : toNumber(limitText.value) })
}
function onDav(checked: boolean) {
  davEnabled.value = checked
  persist({ davEnabled: checked })
}
function onDavContacts(checked: boolean) {
  davContactsEnabled.value = checked
  persist({ davContactsEnabled: checked })
}
</script>

<template>
  <AdminSystemPage id="general" :title="t('general.title')" :description="t('general.pageDescription')">
    <UCard data-setting-section>
      <template #header>
        <h2 class="font-semibold text-highlighted">
          {{ t('general.drive') }}
        </h2>
        <p class="mt-1 text-sm text-muted">
          {{ t('general.driveHint') }}
        </p>
      </template>
      <div class="space-y-3">
        <SettingsMailSettingRow :title="t('general.driveUnlimited')">
          <USwitch :model-value="unlimited" :aria-label="t('general.driveUnlimited')" :disabled="!loaded" @update:model-value="onUnlimited" />
        </SettingsMailSettingRow>
        <SettingsMailSettingRow v-if="!unlimited" :title="t('general.driveLimit')">
          <AdminSystemUnitInput id="drive-limit" v-model="limitText" :unit="t('general.unitGb')" min="0.01" max="1000000" step="any" :disabled="!loaded" @blur="persist({ driveStorageLimitGb: fillEmpty('limitText') })" />
        </SettingsMailSettingRow>
      </div>
    </UCard>
    <UCard data-setting-section>
      <template #header>
        <h2 class="font-semibold text-highlighted">
          {{ t('general.dav') }}
        </h2>
        <p class="mt-1 text-sm text-muted">
          {{ t('general.davHint') }}
        </p>
      </template>
      <div class="space-y-3">
        <SettingsMailSettingRow :title="t('general.davEnabled')">
          <USwitch :model-value="davEnabled" :aria-label="t('general.davEnabled')" :disabled="!loaded" @update:model-value="onDav" />
        </SettingsMailSettingRow>
        <SettingsMailSettingRow :title="t('general.davContactsEnabled')">
          <USwitch :model-value="davContactsEnabled" :aria-label="t('general.davContactsEnabled')" :disabled="!loaded" @update:model-value="onDavContacts" />
        </SettingsMailSettingRow>
      </div>
    </UCard>
  </AdminSystemPage>
</template>

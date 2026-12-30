<script setup lang="ts">
// Drive's own General screen, at upstream's address: the storage limit per account and Drive's activity
// switches. Ported from upstream app-drive src/pages/(admin)/general/page.tsx (the limit also stays on core
// General, as upstream keeps it). The switch saves as soon as it changes; the number box when it loses focus.
import { loadGeneralSettings, saveGeneralSettings } from '~/utils/admin/system/settings'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

const { t } = useLanguage()
const toast = useToast()
useHead({ title: () => t('account.drive') })

const unlimited = ref(true)
const limitText = ref('10')
// What the server holds once every queued save lands.
let saved: number | null | undefined
let saveChain: Promise<void> = Promise.resolve()

// Shares its key with core General, which loads the same settings.
const { data: settings, error: loadError } = useAsyncData('admin-general-settings', loadGeneralSettings)
const loaded = computed(() => Boolean(settings.value))
watch(settings, (value) => {
  if (!value || saved !== undefined) return
  saved = value.driveStorageLimitGb
  unlimited.value = value.driveStorageLimitGb === null
  if (value.driveStorageLimitGb !== null) limitText.value = String(value.driveStorageLimitGb)
}, { immediate: true })
watch(loadError, (error) => {
  if (error) toast.add({ title: error.message || t('general.loadFailed'), color: 'error' })
})

function persist(next: number | null) {
  const previous = saved
  if (!loaded.value || next === previous || (next !== null && !(next > 0))) return
  saved = next
  saveChain = saveChain.then(() => saveGeneralSettings({ driveStorageLimitGb: next })).then(() => {
    toast.add({ id: 'general-settings', title: t('general.saved'), color: 'success' })
  }).catch((error) => {
    if (saved === next) saved = previous
    toast.add({ id: 'general-settings', title: error instanceof Error ? error.message : t('general.saveFailed'), color: 'error' })
  })
}

function onUnlimited(checked: boolean) {
  unlimited.value = checked
  persist(checked ? null : Number(limitText.value))
}

function onLimitBlur() {
  if (String(limitText.value).trim() === '') limitText.value = '0'
  else persist(Number(limitText.value))
}
</script>

<template>
  <AdminSystemPage id="app-drive-general" :title="t('account.drive')">
    <UCard data-setting-section>
      <template #header>
        <h2 class="font-semibold text-highlighted">{{ t('general.drive') }}</h2>
        <p class="mt-1 text-sm text-muted">{{ t('general.driveHint') }}</p>
      </template>
      <div data-section-body>
        <SettingsMailSettingRow :title="t('general.driveUnlimited')">
          <USwitch :model-value="unlimited" :aria-label="t('general.driveUnlimited')" :disabled="!loaded" @update:model-value="onUnlimited" />
        </SettingsMailSettingRow>
        <SettingsMailSettingRow v-if="!unlimited" :title="t('general.driveLimit')">
          <AdminSystemUnitInput id="drive-limit" v-model="limitText" :unit="t('general.unitGb')" min="0.01" max="1000000" step="any" :disabled="!loaded" @blur="onLimitBlur" />
        </SettingsMailSettingRow>
      </div>
    </UCard>
    <AdminActivitySwitches app="app-drive" />
  </AdminSystemPage>
</template>

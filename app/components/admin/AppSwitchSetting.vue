<script setup lang="ts">
// One installation switch on an app's General screen, saved as soon as it changes and put back when the
// server refuses. Ported from the calendar and contacts General pages of upstream's apps.
import type { GeneralSettings } from '~/types/admin/system/misc'
import { loadGeneralSettings, saveGeneralSettings } from '~/utils/admin/system/settings'

const props = defineProps<{ field: 'davEnabled' | 'davContactsEnabled', label: string }>()
const { t } = useLanguage()
const toast = useToast()
const saving = ref(false)
const enabled = ref<boolean | null>(null)
// Shares its key with core General, which loads the same settings.
const { data: settings, error: loadError } = useAsyncData('admin-general-settings', loadGeneralSettings)
watch(settings, (value) => {
  if (value) enabled.value = (value as GeneralSettings)[props.field] === true
}, { immediate: true })
watch(loadError, (error) => {
  if (error) toast.add({ title: error.message || t('general.loadFailed'), color: 'error' })
})

async function change(checked: boolean) {
  enabled.value = checked
  saving.value = true
  try {
    await saveGeneralSettings({ [props.field]: checked })
    if (settings.value) settings.value = { ...settings.value, [props.field]: checked }
    toast.add({ id: 'general-settings', title: t('general.saved'), color: 'success' })
  }
  catch (error) {
    enabled.value = !checked
    toast.add({ id: 'general-settings', title: error instanceof Error ? error.message : t('general.saveFailed'), color: 'error' })
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <UCard data-setting-section>
    <template #header>
      <h2 class="font-semibold text-highlighted">{{ t('general.dav') }}</h2>
      <p class="mt-1 text-sm text-muted">{{ t('general.davHint') }}</p>
    </template>
    <div data-section-body>
      <SettingsMailSettingRow :title="label">
        <USkeleton v-if="enabled === null && !loadError" class="h-6 w-11" />
        <USwitch v-else :model-value="!!enabled" :aria-label="label" :disabled="enabled === null || saving" @update:model-value="change" />
      </SettingsMailSettingRow>
    </div>
  </UCard>
</template>

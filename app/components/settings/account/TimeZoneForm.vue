<script setup lang="ts">
// Ported from legacy/src/components/settings/time-zone-form.tsx: one row whose picker saves as soon as
// a zone is chosen. The first entry, "this device", saves no zone.
import { listTimeZones, saveUserTimeZonePreference, updateUserTimeZone } from '~/utils/settings/account/time-zone'

const props = defineProps<{ userId: string, initialTimeZone: string | null }>()
const { t } = useLanguage()
const toast = useToast()

const DEVICE = '__device__'
const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
const timeZone = ref(props.initialTimeZone ?? '')
const saving = ref(false)
const error = ref<string | null>(null)
const items = computed(() => [
  { value: DEVICE, label: t('settings.timeZone.placeholder', { zone: deviceTimeZone }) },
  ...listTimeZones(deviceTimeZone).map(zone => ({ value: zone, label: zone }))
])

async function choose(value: string) {
  const next = value === DEVICE ? '' : value
  if (next === timeZone.value) return
  const previous = timeZone.value
  timeZone.value = next
  saving.value = true
  error.value = null
  try {
    const saved = await updateUserTimeZone(next)
    timeZone.value = saved ?? ''
    saveUserTimeZonePreference(props.userId, saved)
    toast.add({ title: t('common.saved'), color: 'success' })
  } catch (cause) {
    timeZone.value = previous
    error.value = cause instanceof Error ? cause.message : t('settings.timeZone.failed')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <SettingsMailSettingRow :title="t('settings.timeZone.title')" :description="t('settings.timeZone.description', { zone: deviceTimeZone })" :error="error">
    <USelectMenu
      id="account-time-zone"
      :model-value="timeZone || DEVICE"
      :items="items"
      value-key="value"
      :loading="saving"
      :disabled="saving"
      :aria-label="t('settings.timeZone.title')"
      @update:model-value="choose($event as string)"
    />
  </SettingsMailSettingRow>
</template>

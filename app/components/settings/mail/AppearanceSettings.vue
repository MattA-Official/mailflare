<script setup lang="ts">
// Theme, text size and date and time formats. Ported from upstream's
// src/components/settings/appearance-settings.tsx; the theme is kept by @nuxtjs/color-mode under upstream's
// storage key and defaults to light (nuxt.config.ts), the rest in this browser.
import { type DateOrderPreference, type HourPreference, readDateOrderPreference, readHourPreference, saveDateOrderPreference, saveHourPreference } from '#lib/time/utils'
import { type TextSizePreference, readTextSizePreference, saveTextSizePreference } from '~/utils/text-size'

const { t } = useLanguage()
const colorMode = useColorMode()

const themeItems = computed(() => [
  { value: 'system', label: t('settings.theme.system') },
  { value: 'light', label: t('settings.theme.light') },
  { value: 'dark', label: t('settings.theme.dark') },
])
const textSizeItems = computed(() => [
  { value: 'normal', label: t('settings.textSize.normal') },
  { value: 'small', label: t('settings.textSize.small') },
  { value: 'large', label: t('settings.textSize.large') },
])
const dateItems = computed(() => [
  { value: 'auto', label: t('settings.dateFormat.auto') },
  { value: 'dmy', label: '31 Dec 2026' },
  { value: 'mdy', label: 'Dec 31, 2026' },
  { value: 'ymd', label: '2026-12-31' },
])
const timeItems = computed(() => [
  { value: 'auto', label: t('settings.timeFormat.auto') },
  { value: '12h', label: t('settings.timeFormat.12h') },
  { value: '24h', label: t('settings.timeFormat.24h') },
])

const textSize = ref<TextSizePreference>(readTextSizePreference())
const dateOrder = ref<DateOrderPreference>(readDateOrderPreference())
const hours = ref<HourPreference>(readHourPreference())
watch(textSize, saveTextSizePreference)
watch(dateOrder, saveDateOrderPreference)
watch(hours, saveHourPreference)
</script>

<template>
  <SettingsMailSettingRow :title="t('settings.theme.label')" :description="t('settings.theme.description')">
    <USelect v-model="colorMode.preference" :items="themeItems" :aria-label="t('settings.theme.label')" class="w-40" />
  </SettingsMailSettingRow>
  <SettingsMailSettingRow :title="t('settings.textSize.label')">
    <USelect v-model="textSize" :items="textSizeItems" :aria-label="t('settings.textSize.label')" class="w-40" />
  </SettingsMailSettingRow>
  <SettingsMailSettingRow :title="t('settings.dateFormat.label')">
    <USelect v-model="dateOrder" :items="dateItems" :aria-label="t('settings.dateFormat.label')" class="w-40" />
  </SettingsMailSettingRow>
  <SettingsMailSettingRow :title="t('settings.timeFormat.label')">
    <USelect v-model="hours" :items="timeItems" :aria-label="t('settings.timeFormat.label')" class="w-40" />
  </SettingsMailSettingRow>
</template>

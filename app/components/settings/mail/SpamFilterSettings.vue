<script setup lang="ts">
// Ported from upstream's src/components/settings/spam-filter-settings.tsx.
type Strictness = 'relaxed' | 'normal' | 'strict'
type SpamSettings = { enabled?: boolean, strictness?: Strictness }

const STRICTNESS_OPTIONS = [
  { value: 'relaxed', label: 'settings.spam.strictness.relaxed' },
  { value: 'normal', label: 'settings.spam.strictness.normal' },
  { value: 'strict', label: 'settings.spam.strictness.strict' },
] as const

const { t } = useLanguage()
const { data, status, error: loadError } = useAsyncData(
  'settings-spam-protection',
  () => api<SpamSettings>('/api/settings/spam').then(body => ({ enabled: body.enabled !== false, strictness: body.strictness ?? 'strict' })),
  { default: () => ({ enabled: true, strictness: 'strict' as Strictness }) },
)
const saving = ref(false)
const loading = computed(() => saving.value || status.value === 'pending')
const saveError = ref<string | null>(null)
const error = computed(() => saveError.value ?? (loadError.value ? apiErrorMessage(loadError.value, t('settings.spam.loadFailed')) : null))
const strictnessItems = computed(() => STRICTNESS_OPTIONS.map(option => ({ value: option.value, label: t(option.label) })))

async function save(patch: Partial<{ enabled: boolean, strictness: Strictness }>) {
  const previous = { ...data.value }
  data.value = { ...data.value, ...patch }
  saving.value = true
  saveError.value = null
  try {
    const body = await api<SpamSettings>('/api/settings/spam', { method: 'PATCH', body: patch })
    data.value = { enabled: body.enabled !== false, strictness: body.strictness ?? data.value.strictness }
  } catch (cause) {
    data.value = previous
    saveError.value = cause instanceof Error ? cause.message : t('settings.spam.updateFailed')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="space-y-3">
    <SettingsMailSettingRow :title="t('settings.spam.title')" :description="t('settings.spam.description')">
      <USwitch :model-value="data.enabled" :disabled="loading" :aria-label="t('settings.spam.enable')" @update:model-value="value => save({ enabled: value })" />
    </SettingsMailSettingRow>
    <div class="rounded-xl bg-elevated/50 p-4">
      <p class="text-sm font-medium text-highlighted">{{ t('settings.spam.strictness') }}</p>
      <p class="mt-1 text-sm text-muted">{{ t('settings.spam.strictnessDescription') }}</p>
      <URadioGroup
        class="mt-3"
        :model-value="data.strictness"
        :items="strictnessItems"
        :aria-label="t('settings.spam.strictness')"
        :disabled="loading || !data.enabled"
        @update:model-value="value => save({ strictness: value as Strictness })"
      />
    </div>
    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" class="mx-4 w-auto" />
  </div>
</template>

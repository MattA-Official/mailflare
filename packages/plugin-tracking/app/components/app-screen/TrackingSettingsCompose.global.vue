<script setup lang="ts">
// Whether new messages start with read receipts on: the read-receipt plugin's `settings.compose` slot (upstream's
// packages/plugin-tracking/src/components/default-setting.tsx, 0.6.0).
import type { ComposePreferences } from '#lib/compose/types'
import { loadComposePreferences, updateComposePreferences } from '~/utils/compose/compose-preferences'

const { t } = useLanguage()
const enabled = ref(false)
const loading = ref(true)
const saving = ref(false)
const error = ref<'failed' | 'migration' | null>(null)

onMounted(() => {
  void loadComposePreferences()
    .then((preferences: ComposePreferences) => { enabled.value = preferences.trackOpensDefault })
    .catch(() => { error.value = 'failed' })
    .finally(() => { loading.value = false })
})

async function change(next: boolean) {
  enabled.value = next
  saving.value = true
  error.value = null
  try {
    enabled.value = (await updateComposePreferences({ trackOpensDefault: next })).trackOpensDefault
  } catch (cause) {
    enabled.value = !next
    error.value = cause instanceof Error && cause.message === 'MIGRATION_REQUIRED' ? 'migration' : 'failed'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <SettingsMailSettingRow :title="t('settings.compose.trackOpensTitle')" :description="t('settings.compose.trackOpensDescription')">
    <USwitch
      :model-value="enabled"
      :disabled="loading || saving"
      :aria-label="t('settings.compose.trackOpensTitle')"
      @update:model-value="change($event)"
    />
  </SettingsMailSettingRow>
  <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error === 'migration' ? t('settings.compose.migrationRequired') : t('settings.compose.failed')" class="mx-4 w-auto" />
</template>

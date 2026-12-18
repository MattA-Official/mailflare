<script setup lang="ts">
// The `settings` screen of the Calls app, shown on Admin -> System -> Calls: the video provider choice. It works
// while the app is off, so a provider can be chosen before the app is switched on.
// Ported from upstream's packages/plugin-app-calls/src/pages/settings.tsx (0.6.0).
import { fetchVideoSettings, saveVideoProvider, type VideoSettings } from '../../utils/calls/calls-page'

const { t } = useLanguage()
const toast = useToast()
const saving = ref(false)
const { data: settings, status, error: loadError } = useAsyncData('admin-calls', fetchVideoSettings)
const error = ref<string | null>(null)
const shownError = computed(() => error.value ?? (loadError.value ? apiErrorMessage(loadError.value, t('videoCalls.saveFailed')) : null))
const chosen = computed(() => settings.value?.providers.find(entry => entry.provider === settings.value?.chosen) ?? null)
const items = computed(() => [{ value: '', label: t('videoCalls.none') }, ...(settings.value?.providers ?? []).map(entry => ({ value: entry.provider, label: entry.name }))])

async function choose(value: unknown) {
  const provider = typeof value === 'string' && value ? value : null
  saving.value = true
  error.value = null
  try {
    settings.value = await saveVideoProvider(provider) as VideoSettings
    toast.add({ title: t('videoCalls.saved'), color: 'success' })
  }
  catch (cause) {
    error.value = apiErrorMessage(cause, t('videoCalls.saveFailed'))
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="space-y-6">
    <p class="text-sm text-muted">
      {{ t('videoCalls.description') }}
    </p>
    <UAlert v-if="shownError" color="error" variant="subtle" icon="i-lucide-circle-alert" :description="shownError" role="alert" />
    <USkeleton v-if="status === 'pending'" class="h-24" />
    <UEmpty v-else-if="settings && settings.providers.length === 0" icon="i-lucide-video-off" :title="t('videoCalls.noProviders')" variant="outline" />
    <UCard v-else-if="settings">
      <URadioGroup
        :legend="t('videoCalls.provider')"
        :items="items"
        :model-value="settings.chosen ?? ''"
        :disabled="saving"
        @update:model-value="choose"
      />
    </UCard>
    <!-- The chosen provider may bring its own settings (for Cloudflare: which RealtimeKit app to use). -->
    <AppScreen v-if="chosen?.pluginId" :key="chosen.pluginId" :app="chosen.pluginId" name="settings" />
  </div>
</template>

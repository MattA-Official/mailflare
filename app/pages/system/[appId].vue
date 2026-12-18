<script setup lang="ts">
// One app, opened from Admin -> System: its on/off switch and, below it, the settings screen its package provides
// (see app/utils/app-screens.ts). The screen works while the app is off, so it can be set up before it is switched on.
// Ported from upstream's src/app/(admin)/system/[appId]/page.tsx (0.6.0).
import { changePlugin, fetchPlugins } from '~/utils/admin/system/plugins'
import { useAppScreens } from '~/utils/app-screens'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

const { t } = useLanguage()
const route = useRoute()
const screens = useAppScreens()
const appId = computed(() => (typeof route.params.appId === 'string' ? route.params.appId : ''))
const { data, status, error: loadError } = useAsyncData('admin-plugins', fetchPlugins)
const app = computed(() => data.value?.plugins.find(plugin => plugin.id === appId.value && plugin.kind === 'app' && plugin.inBuild) ?? null)
const busy = ref(false)
const actionError = ref<string | null>(null)
const error = computed(() => actionError.value ?? (loadError.value ? t('plugins.loadFailed') : null))

async function toggle(enabled: boolean) {
  if (!app.value) return
  busy.value = true
  actionError.value = null
  try {
    data.value = await changePlugin({ id: app.value.id, action: enabled ? 'enable' : 'disable' })
    // The apps menu and the system page read their own answers.
    resetVisibleApps()
    resetEnabledPlugins()
    void refreshNuxtData('admin-system')
  }
  catch (cause) {
    actionError.value = apiErrorMessage(cause, t('plugins.loadFailed'))
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <AdminSystemPage id="system-app" :title="app?.name ?? t('system.title')" :description="app?.description ?? undefined">
    <template #actions>
      <UButton to="/system" color="neutral" variant="ghost" icon="i-lucide-arrow-left" :label="t('system.app.back')" />
      <USwitch
        v-if="app"
        :model-value="app.enabled"
        :disabled="busy || !!app.required"
        :aria-label="t('plugins.toggle', { name: app.name })"
        @update:model-value="toggle"
      />
    </template>
    <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :description="error" role="alert" />
    <USkeleton v-if="status === 'pending' && !data" class="h-32" />
    <UEmpty v-else-if="data && !app" icon="i-lucide-package-x" :title="t('system.app.notFound')" variant="outline" />
    <template v-else-if="app">
      <UAlert v-if="!app.enabled" color="warning" variant="subtle" icon="i-lucide-power-off" :description="t('system.app.off', { name: app.name })" role="status" />
      <AppScreen v-if="screens.has(app.id, 'settings')" :app="app.id" name="settings" />
      <UEmpty v-else icon="i-lucide-settings" :title="t('system.app.noSettings')" variant="outline" />
    </template>
  </AdminSystemPage>
</template>

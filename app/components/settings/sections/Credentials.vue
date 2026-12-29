<script setup lang="ts">
// Settings -> Password and Credentials (API keys, app passwords, MCP credentials, devices): one page per `?settings=credentials/<sub>`.
// Ported from upstream's src/app/(settings)/settings/credentials/page.tsx.
const props = defineProps<{ sub?: string }>()
const { t } = useLanguage()
const creatingKey = ref(false)
const page = computed(() => (['api-keys', 'app-passwords', 'mcp', 'devices'].includes(props.sub ?? '') ? props.sub : 'password'))
</script>

<template>
  <SettingsSectionsPassword v-if="page === 'password'" />
  <AppPage v-else-if="page === 'api-keys'" id="settings-api-keys" :title="t('apiKeys.title')" :description="t('apiKeys.description')" :crumbs="[{ label: t('settings.nav.credentials') }, { label: t('settings.nav.apiKeys') }]">
    <template #actions>
      <UButton icon="i-lucide-plus" :label="t('apiKeys.new')" @click="creatingKey = true" />
    </template>
    <SettingsAccountApiKeysSettings v-model:create-open="creatingKey" />
  </AppPage>
  <AppPage v-else-if="page === 'app-passwords'" id="settings-app-passwords" :title="t('settingsPage.appPasswords.title')" :description="t('settingsPage.appPasswords.description')" :crumbs="[{ label: t('settings.nav.credentials') }, { label: t('settings.nav.appPasswords') }]">
    <UCard>
      <SettingsAccountAppPasswordsSettings />
    </UCard>
  </AppPage>
  <SettingsAccountMcpCredentials v-else-if="page === 'mcp'" />
  <AppPage v-else id="settings-devices" :title="t('settingsPage.security.devices')" :description="t('settingsPage.security.devicesDescription')" :crumbs="[{ label: t('settings.nav.credentials') }, { label: t('settings.nav.devices') }]">
    <UCard>
      <SettingsAccountDeviceSettings />
    </UCard>
  </AppPage>
</template>

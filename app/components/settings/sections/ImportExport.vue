<script setup lang="ts">
// Settings -> Import & Export: both on one page. Ported from upstream's
// src/app/(settings)/settings/import-export/page.tsx.
const { t } = useLanguage()
</script>

<template>
  <SettingsMailSettingsPage id="settings-import-export" :title="t('settings.nav.importExport')">
    <SettingsSectionsImport />
    <SettingsSectionsExport />
  </SettingsMailSettingsPage>
</template>

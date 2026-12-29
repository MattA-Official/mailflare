<script setup lang="ts">
// A plugin's own settings page, listed under its app in Settings. Ported from upstream's
// src/app/(settings)/settings/plugins/page.tsx (c663d05).
const props = defineProps<{ pluginId: string }>()
const { t } = useLanguage()
const pages = usePluginSettingsPages()
const page = computed(() => pages.value.find(item => item.id === props.pluginId))
</script>

<template>
  <AppPage id="settings-plugin" :title="page?.title ?? t('admin.nav.plugins')" :description="page?.description">
    <AppScreen v-if="page" :app="page.id" name="settings-plugins" />
  </AppPage>
</template>

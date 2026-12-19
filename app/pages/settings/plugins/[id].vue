<script setup lang="ts">
// A plugin's own settings page, under Plugins in Settings. Ported from upstream's
// src/app/(settings)/settings/plugins/page.tsx (c663d05).
definePageMeta({ layout: 'dashboard', nav: 'settings' })

const { t } = useLanguage()
const route = useRoute()
const pages = usePluginSettingsPages()
const page = computed(() => pages.value.find(item => item.id === route.params.id))
</script>

<template>
  <AppPage id="settings-plugin" :title="page?.title ?? t('admin.nav.plugins')" :description="page?.description">
    <AppScreen v-if="page" :app="page.id" name="settings-plugins" />
  </AppPage>
</template>

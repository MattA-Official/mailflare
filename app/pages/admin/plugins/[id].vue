<script setup lang="ts">
// A plugin's own admin settings page, listed under its app in the Admin menu. Ported from upstream's
// src/app/(admin)/admin/plugins/[id]/page.tsx (2f80be0).
definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

const { t } = useLanguage()
const route = useRoute()
const pages = usePluginAdminPages()
const page = computed(() => pages.value.find(item => item.id === route.params.id))
useHead({ title: () => page.value?.title ?? t('admin.nav.plugins') })
</script>

<template>
  <AdminSystemPage id="admin-plugin" :title="page?.title ?? t('admin.nav.plugins')">
    <AppScreen v-if="page" :app="page.id" name="admin-plugins" />
    <UEmpty v-else variant="outline" icon="i-lucide-puzzle" :title="t('admin.nav.plugins')" />
  </AdminSystemPage>
</template>

<script setup lang="ts">
// The standard page header inside a UDashboardPanel: the sidebar toggle, the title, and the page's own
// controls. `search` adds the mail search box; mail pages also show the DNS-skipped banner below. Every
// signed-in page uses it so the assistant toggle and the apps menu are always in the same place.
// `mobileTitle` shows the title on phones only, for pages that open with their own large title.
withDefaults(defineProps<{ title?: string, search?: boolean, banner?: boolean, mobileTitle?: boolean }>(), { title: undefined, banner: undefined })
</script>

<template>
  <UDashboardNavbar :title="title" :ui="{ title: mobileTitle ? 'md:hidden' : search || $slots.default ? 'max-lg:hidden' : undefined, center: 'flex min-w-0 flex-1 justify-center', root: 'relative' }">
    <template #leading>
      <UDashboardSidebarCollapse />
      <slot name="leading" />
    </template>
    <template v-if="search || $slots.default" #default>
      <AppHeaderSearch v-if="search" />
      <slot />
    </template>
    <template #right>
      <slot name="right" />
      <AgentAssistantToggle />
      <AppAppsMenu />
    </template>
  </UDashboardNavbar>
  <AppDnsSkippedBanner v-if="banner ?? search" />
</template>

<script setup lang="ts">
// The screens AppPluginRoot shows. Once the list of switched-on plugins is known, it also removes stylesheets that
// other plugins left to apply at page load (upstream's BootCssCleanup).
import { removeStaleBootCss } from '~/utils/boot-css'

const { enabled } = usePlugins()
const { has } = useAppScreens()
const roots = computed(() => (enabled.value ?? []).filter(id => has(id, 'app-root')))
watch(enabled, (value) => {
  // null is "not known yet", which is different from an empty list.
  if (value) removeStaleBootCss(new Set(value))
}, { immediate: true })
</script>

<template>
  <div class="contents">
    <AppScreen v-for="id in roots" :key="id" :app="id" name="app-root" />
  </div>
</template>

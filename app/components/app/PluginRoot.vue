<script setup lang="ts">
// Fork-only form of upstream's `app.root` plugin slot (SDK 1.5.0, 24e2568): on every page, each switched-on plugin's
// AppScreen<Plugin>AppRoot screen, for things not tied to a screen such as a stylesheet. Once the list of switched-on
// plugins is known, it also removes stylesheets that other plugins left to apply at page load (BootCssCleanup).
import { removeStaleBootCss } from '~/utils/boot-css'

const { enabled } = usePlugins()
const { has } = useAppScreens()
const roots = computed(() => (enabled.value ?? []).filter(id => has(id, 'app-root')))
// Signing in or out keeps the app mounted, so the screens are remounted to ask again.
const session = ref(0)
const bump = () => { session.value += 1 }
onMounted(() => window.addEventListener(AUTH_SESSION_CHANGED_EVENT, bump))
onBeforeUnmount(() => window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, bump))
watch(enabled, (value) => {
  // null is "not known yet", which is different from an empty list.
  if (value) removeStaleBootCss(new Set(value))
}, { immediate: true })
</script>

<template>
  <div :key="session" class="contents">
    <AppScreen v-for="id in roots" :key="id" :app="id" name="app-root" />
  </div>
</template>

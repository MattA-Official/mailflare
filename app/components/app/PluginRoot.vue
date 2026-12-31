<script setup lang="ts">
// Fork-only form of upstream's `app.root` plugin slot (SDK 1.5.0, 24e2568): on every page, each switched-on plugin's
// AppScreen<Plugin>AppRoot screen, for things not tied to a screen such as a stylesheet. Only for a signed-in account,
// as the plugin list needs one; keyed by the account, so signing in as someone else asks again.
const user = useCurrentUser()
</script>

<template>
  <AppPluginRootScreens v-if="user" :key="user.id" />
</template>

<script setup lang="ts">
// Fork-only. Upstream's PluginSlot: shows a plugin's screen for one place in the app (the composer toolbar, the
// reader, a settings page) while the plugin is built and switched on. The screen is the plugin layer's global
// component AppScreen<Plugin><Name> (app/utils/app-screens.ts).
defineOptions({ inheritAttrs: false })
const props = defineProps<{ plugin: string, name: string }>()
const { isEnabled } = usePlugins()
</script>

<template>
  <AppScreen v-if="isEnabled(props.plugin)" :app="props.plugin" :name="props.name" v-bind="$attrs" />
</template>

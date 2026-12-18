<script setup lang="ts">
// Fork-only. Shows one screen an app package offers (see app/utils/app-screens.ts), or nothing when the build has none.
import { appScreenName } from '~/utils/app-screens'

const props = defineProps<{ app: string, name: string }>()
const instance = getCurrentInstance()
const screen = computed(() => instance?.appContext.components[appScreenName(props.app, props.name)] ?? null)
</script>

<template>
  <component :is="screen" v-if="screen" v-bind="$attrs" />
</template>

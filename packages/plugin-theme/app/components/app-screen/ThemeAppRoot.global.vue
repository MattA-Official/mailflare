<script setup lang="ts">
// On every page: keeps the applied colors in step, also when another tab changes them. Ported from upstream's
// plugin-theme src/theme-style.tsx (upstream's `app.root` slot).
import { applyCss, themeCss } from '../../utils/theme/theme-utils'
import { useTheme } from '../../utils/theme/use-theme'

const theme = useTheme()
const css = computed(() => themeCss(theme.value))
let ready = false
onMounted(() => { ready = true })
// The first value is the default state, read before the browser's copy; applying it would wipe the boot stylesheet.
watch(css, (value) => { if (ready) applyCss(value) })
</script>

<template>
  <span hidden />
</template>

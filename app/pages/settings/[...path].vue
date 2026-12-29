<script setup lang="ts">
// Settings open as a modal over the page (upstream's SettingsModal, chosen by Matt on 2026-12-29). An old
// `/settings/...` address opens the inbox with the modal on the same section (upstream's getLegacySettingsHref),
// or the launcher while Email is off for this account.
import { SETTINGS_PARAM, legacySettingsValue } from '~/utils/settings/modal'

definePageMeta({
  middleware: (to) => {
    const { isVisible } = useVisibleApps()
    const query = { ...to.query, [SETTINGS_PARAM]: legacySettingsValue(to.path) }
    return navigateTo({ path: isVisible('app-email') ? '/inbox' : '/launch', query, hash: to.hash }, { replace: true })
  },
})
</script>

<template>
  <div />
</template>

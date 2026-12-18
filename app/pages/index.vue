<script setup lang="ts">
// Upstream shows a marketing landing page here. A personal install goes straight to the account's landing page
// (upstream's getLandingPath: the entry app, else the inbox, else its first app, else /welcome).
definePageMeta({ auth: { mode: 'public' } })
const info = await fetchSessionInfo()
// A network failure keeps the old behaviour (the inbox, whose guard lets an already loaded app through).
await navigateTo(!info || info.status === 200 ? landingOf(info) : '/login', { replace: true })
</script>

<template>
  <div />
</template>

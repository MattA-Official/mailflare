<script setup lang="ts">
definePageMeta({ layout: 'dashboard', auth: { app: 'app-email', requireMailbox: true } })
const route = useRoute()
</script>

<template>
  <MessagesMessageDetail :message-id="String(route.params.messageId)" />
</template>

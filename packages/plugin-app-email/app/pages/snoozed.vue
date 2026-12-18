<script setup lang="ts">
import { snoozedFolderConfig } from '~/utils/messages/folder-configs'

definePageMeta({ layout: 'dashboard', auth: { app: 'app-email', requireMailbox: true } })
</script>

<template>
  <MessagesSplitLayout :config="snoozedFolderConfig" />
</template>

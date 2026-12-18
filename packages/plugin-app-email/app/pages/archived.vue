<script setup lang="ts">
import { archivedFolderConfig } from '~/utils/messages/folder-configs'

definePageMeta({ layout: 'dashboard', auth: { app: 'app-email', requireMailbox: true } })
</script>

<template>
  <MessagesSplitLayout :config="archivedFolderConfig" />
</template>

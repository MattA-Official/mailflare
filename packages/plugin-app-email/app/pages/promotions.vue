<script setup lang="ts">
import { promotionsFolderConfig } from '~/utils/messages/folder-configs'

definePageMeta({ layout: 'dashboard', auth: { app: 'app-email', requireMailbox: true } })
</script>

<template>
  <MessagesSplitLayout :config="promotionsFolderConfig" />
</template>

<script setup lang="ts">
// A label: the inbox filtered to conversations that carry it. Ported from
// legacy/src/app/(dashboard)/labels/[labelId]/layout.tsx and use-custom-folder-config.ts.
import { useCustomFolderConfig } from '~/composables/messages/useCustomFolderConfig'

definePageMeta({ layout: 'dashboard', auth: { app: 'app-email', requireMailbox: true } })
const route = useRoute()
const config = useCustomFolderConfig(() => String(route.params.labelId))
</script>

<template>
  <MessagesSplitLayout :config="config" />
</template>

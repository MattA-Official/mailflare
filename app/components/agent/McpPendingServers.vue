<script setup lang="ts">
// MCP servers used only in this chat, with the buttons that save them. Ported from upstream's mcp-pending-servers.tsx.
import type { McpTemporaryServer } from '#lib/agent/mcp/types'

defineProps<{ servers: McpTemporaryServer[], busy: boolean }>()
const emit = defineEmits<{ save: [server: McpTemporaryServer, always: boolean], remove: [server: McpTemporaryServer] }>()
const { t } = useLanguage()
</script>

<template>
  <div v-if="servers.length" class="mx-auto w-full max-w-3xl space-y-2 px-4 pb-2">
    <div v-for="server in servers" :key="server.id" class="flex flex-wrap items-center justify-end gap-2 rounded-xl border border-default p-3 text-xs">
      <div class="min-w-0 flex-1">
        <p class="truncate font-medium text-highlighted">{{ server.name }}</p>
        <p class="truncate text-muted">{{ t('agent.mcp.unsaved', { url: server.url }) }}</p>
      </div>
      <UButton size="sm" :disabled="busy" :label="t('agent.mcp.save')" @click="emit('save', server, false)" />
      <UButton size="sm" color="neutral" variant="outline" :disabled="busy" :label="t('agent.mcp.alwaysSave')" @click="emit('save', server, true)" />
      <UButton size="sm" color="neutral" variant="ghost" :disabled="busy" :label="t('mcp.settings.remove')" @click="emit('remove', server)" />
    </div>
  </div>
</template>

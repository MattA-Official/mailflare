<script setup lang="ts">
// The files that go with the next message of the open chat. Ported from upstream's chat-file-chips.tsx.
import type { AgentChatFile } from '#lib/agent/types'

defineProps<{ files: AgentChatFile[] }>()
const emit = defineEmits<{ remove: [name: string] }>()
const { t } = useLanguage()
</script>

<template>
  <div v-if="files.length" class="mx-auto flex w-full max-w-3xl flex-wrap gap-1.5 px-4 pb-1.5">
    <UBadge
      v-for="file in files"
      :key="file.name"
      color="neutral"
      variant="soft"
      size="lg"
      icon="i-lucide-file-text"
      class="max-w-full rounded-full pe-1"
    >
      <span class="truncate">{{ file.name }}</span>
      <template #trailing>
        <UTooltip :text="t('agent.files.remove', { name: file.name })">
          <UButton color="neutral" variant="link" size="xs" icon="i-lucide-x" class="p-0.5" :aria-label="t('agent.files.remove', { name: file.name })" @click="emit('remove', file.name)" />
        </UTooltip>
      </template>
    </UBadge>
  </div>
</template>

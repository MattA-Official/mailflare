<script setup lang="ts">
// The reader column before a message is opened, or while rows are selected: the reader's header,
// disabled (or the selection's actions), over a placeholder. Ported from empty-message-pane.tsx and
// the selection view of message-split-layout.tsx.
import { useReadingLayoutState } from '~/composables/messages/useMessageListContext'
import type { MessageFolder } from '~/types/messages'
import type { SelectedMessage } from '~/utils/messages/types'

const props = defineProps<{ folder: MessageFolder, bulkFolder?: MessageFolder, selectedMessages?: SelectedMessage[] }>()
const emit = defineEmits<{ clearSelection: [] }>()
const { t } = useLanguage()
const { menuInReader, stacked } = useReadingLayoutState()
const selecting = computed(() => (props.selectedMessages?.length ?? 0) > 0)

const actions = computed(() => {
  const received = props.folder !== 'sent' && props.folder !== 'scheduled'
  return [
    props.folder === 'archived' ? { label: t('common.unarchive'), icon: 'i-lucide-archive-restore' } : { label: t('common.archive'), icon: 'i-lucide-archive' },
    ...(received ? [props.folder === 'spam' ? { label: t('common.notSpam'), icon: 'i-lucide-shield-check' } : { label: t('common.reportSpam'), icon: 'i-lucide-shield-alert' }] : []),
    { label: props.folder === 'trash' || props.folder === 'spam' ? t('common.deleteForever') : t('actions.moveToTrash'), icon: 'i-lucide-trash-2' },
  ]
})
const secondary = computed(() => [
  { label: t('note.add'), icon: 'i-lucide-sticky-note' },
  { label: t('message.reply'), icon: 'i-lucide-reply' },
  { label: t('message.forward'), icon: 'i-lucide-forward' },
  { label: t('common.more'), icon: 'i-lucide-ellipsis' },
])
</script>

<template>
  <UDashboardPanel id="message-reader" :ui="{ body: 'p-0 sm:p-0 gap-0', root: stacked ? 'min-h-0' : undefined }">
    <template #header>
      <MessagesBulkActionBar
        v-if="selecting && selectedMessages"
        :folder="bulkFolder"
        :selected-messages="selectedMessages"
        @clear-selection="emit('clearSelection')"
      >
        <template #end>
          <MessagesReadingLayoutMenu v-if="menuInReader" />
        </template>
      </MessagesBulkActionBar>
      <div v-else class="flex h-(--ui-header-height) shrink-0 items-center gap-3 border-b border-default px-2">
        <div class="ml-2 flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
          <UButton v-for="action in actions" :key="action.label" :icon="action.icon" color="neutral" variant="ghost" size="sm" class="rounded-full" :aria-label="action.label" disabled />
          <USeparator orientation="vertical" class="mx-2 h-5" />
          <UButton v-for="action in secondary" :key="action.label" :icon="action.icon" color="neutral" variant="ghost" size="sm" class="rounded-full" :aria-label="action.label" disabled />
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <UButton icon="i-lucide-chevron-left" color="neutral" variant="ghost" size="sm" class="rounded-full" :aria-label="t('message.nav.newer')" disabled />
          <UButton icon="i-lucide-chevron-right" color="neutral" variant="ghost" size="sm" class="rounded-full" :aria-label="t('message.nav.older')" disabled />
          <MessagesReadingLayoutMenu v-if="menuInReader" />
        </div>
      </div>
    </template>
    <template #body>
      <div class="flex h-full items-center justify-center px-6">
        <p class="text-sm text-muted">{{ selecting ? t('common.selectedCount', { count: selectedMessages?.length ?? 0 }) : t('message.noneSelected') }}</p>
      </div>
    </template>
  </UDashboardPanel>
</template>

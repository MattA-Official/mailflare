<script setup lang="ts">
// Bulk actions for a selection made in the list beside or above the reader. The selection replaces
// the open message, and the bar takes the reader toolbar's row. Ported from bulk-message-action-bar.tsx.
import type { BulkMessageAction } from '#handlers/api/messages/bulk/types'
import { PartialDeleteError } from '#lib/messages/permanent-delete-utils'
import { setConversationLabel } from '~/utils/labels/client'
import { runBulkMessageAction } from '~/utils/messages/list-utils'
import type { MessageFolder } from '~/types/messages'
import type { SelectedMessage } from '~/utils/messages/types'

const props = defineProps<{ folder?: MessageFolder, selectedMessages: SelectedMessage[] }>()
const emit = defineEmits<{ clearSelection: [] }>()
const { t } = useLanguage()
const pending = ref(false)
const error = ref<string | null>(null)
const hasUnreadSelection = computed(() => props.selectedMessages.some(message => !message.read))

async function runAction(action: BulkMessageAction, folderId?: string) {
  if (props.selectedMessages.length === 0) return
  pending.value = true
  error.value = null
  try {
    const ids = props.selectedMessages.map(message => message.id)
    // A label goes on the conversation; the mail stays where it is (as on the folder page).
    if (action === 'folder' && folderId) await Promise.all(ids.map(id => setConversationLabel(id, folderId, true)))
    else await runBulkMessageAction(ids, action, true, folderId)
    emit('clearSelection')
  }
  catch (actionError) {
    error.value = actionError instanceof PartialDeleteError ? t('actions.error.deleteSkipped') : t('actions.error.update')
  }
  finally {
    pending.value = false
  }
}
</script>

<template>
  <div role="region" :aria-label="t('common.selectedCount', { count: selectedMessages.length })" class="shrink-0 border-b border-default">
    <!-- Same height and edges as the reader's toolbar, so the rows line up. -->
    <div class="flex h-(--ui-header-height) items-center gap-3 px-2">
      <div class="ml-2 min-w-0 flex-1 overflow-x-auto">
        <MessagesBulkToolbar
          :selected-count="selectedMessages.length"
          hide-selected-count
          :has-unread-selection="hasUnreadSelection"
          :pending="pending"
          :folder="folder"
          @action="runAction"
          @clear-selection="emit('clearSelection')"
        />
      </div>
      <slot name="end" />
    </div>
    <p v-if="error" role="alert" class="px-6 pb-2 text-sm font-medium text-error">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
// Reply, reply all and forward, pinned under the reader and lined up with the message body. Ported from upstream's
// app-email src/system/components/message-actions/message-reply-bar.tsx.
import { useReplyActions, type ReplyActionsInput } from '~/composables/messages/useReplyActions'

const props = defineProps<ReplyActionsInput>()
const { t } = useLanguage()
const { handleReply, handleForward, canReplyAll, canForward, pending, error } = useReplyActions(() => ({ ...props }))
const actions = computed(() => [
  { label: t('message.reply'), icon: 'i-lucide-reply', run: () => handleReply('reply'), show: true },
  { label: t('message.replyAll'), icon: 'i-lucide-reply-all', run: () => handleReply('replyAll'), show: canReplyAll.value },
  { label: t('message.forward'), icon: 'i-lucide-forward', run: handleForward, show: canForward.value },
].filter(action => action.show))
</script>

<template>
  <div class="flex shrink-0 flex-wrap items-center gap-2 border-t border-default px-4 py-3 sm:ps-[78px]">
    <UButton
      v-for="action in actions"
      :key="action.label"
      color="neutral"
      variant="outline"
      :icon="action.icon"
      :label="action.label"
      :disabled="pending"
      @click="void action.run()"
    />
    <span v-if="error" role="alert" class="text-xs text-error">{{ error }}</span>
  </div>
</template>

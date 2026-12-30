<script setup lang="ts">
// One exchange: the user's message, the assistant's work log, its reply and any actions to approve.
// Ported from legacy/src/components/agent/agent-turn.tsx and the action parts of tool-activity.tsx.
import type { AgentDraftAction, AgentMessage, AgentTurn } from '~/types/agent/agent'
import type { TranslationKey } from '#lib/i18n/types'
import { agentActionProposal, agentEmailLinkHref, draftFromToolContent, formatAgentDuration, isAgentChangeAction, stripMarkdownTables } from '~/utils/agent/agent-utils'

const props = defineProps<{ turn: AgentTurn, draftActions: AgentDraftAction[], approvingId: string | null, busy?: boolean }>()
const emit = defineEmits<{ openDraft: [draftId: string], approveDraft: [draftId: string, revision: number], approveAction: [item: AgentMessage, choice?: 'always' | 'deny'], updateItem: [id: string, content: string], rewrite: [message: AgentMessage, mode: 'edit' | 'regenerate', text?: string] }>()
const { t } = useLanguage()
const workOpen = ref(props.turn.running)
const editing = ref(false)
const draft = ref('')
watch(() => props.turn.running, (running) => {
  workOpen.value = running
  if (running) editing.value = false
})
// Only messages the server has saved can be edited or regenerated from.
const saved = computed(() => !!props.turn.user?.id.startsWith('chat_'))

function rewrite(mode: 'edit' | 'regenerate', text?: string) {
  if (!props.turn.user || !saved.value || props.busy) return
  editing.value = false
  emit('rewrite', props.turn.user, mode, text)
}

function startEdit() {
  draft.value = props.turn.user?.content ?? ''
  editing.value = true
}

function submitEdit() {
  const next = draft.value.trim()
  if (!next || next === props.turn.user?.content) {
    editing.value = false
    return
  }
  rewrite('edit', next)
}
// The emails already show as a table to confirm, so the reply does not repeat them (upstream 100369d).
const answer = computed(() => {
  const content = props.turn.assistant?.content
  const hasBatch = props.turn.activity.some(item => item.role === 'tool' && item.toolName === 'propose_emails')
  return hasBatch && content ? stripMarkdownTables(content) : content
})
const turnDraftActions = computed(() => props.draftActions.filter(action => props.turn.activity.some(item => item.id === action.messageId)))
const pendingActions = computed(() => props.turn.activity
  .filter(item => item.role === 'tool')
  .map(item => ({ item, proposal: agentActionProposal(item.content) }))
  .filter(({ item, proposal }) => proposal?.status === 'pending_approval' && !draftFromToolContent(item.content)))
// An unsubscribe the sender's page must finish comes back as a link.
const unsubscribeLinks = computed(() => props.turn.activity
  .filter(item => item.role === 'tool')
  .map(item => ({ item, link: agentActionProposal(item.content)?.link }))
  .filter((entry): entry is { item: AgentMessage, link: string } => !!entry.link && /^https?:\/\//i.test(entry.link)))

function approveLabel(proposal: NonNullable<ReturnType<typeof agentActionProposal>>, item: AgentMessage) {
  if (props.approvingId === item.id) return t('agent.activity.approving')
  if (isAgentChangeAction(proposal.action)) return t('agent.action.approve')
  if (proposal.action === 'edit_draft') return t('agent.calendarReview.confirmUpdate')
  if (proposal.action === 'discard_draft') return t('agent.activity.approveDiscard')
  if (proposal.action === 'mark_email_read') return t('agent.activity.approveStatus')
  return t('agent.activity.approveMove', { destination: proposal.destination ?? '' })
}
</script>

<template>
  <div class="space-y-3 py-2">
    <div v-if="turn.user" class="group/message ml-auto flex max-w-[90%] flex-col items-end" :class="editing ? 'w-full' : 'w-fit'">
      <form v-if="editing" class="w-full space-y-2" @submit.prevent="submitEdit">
        <UTextarea v-model="draft" :rows="3" :maxlength="4000" autoresize autofocus :aria-label="t('agent.message.edit')" />
        <div class="flex justify-end gap-2">
          <UButton type="button" size="sm" color="neutral" variant="outline" :label="t('common.cancel')" @click="editing = false" />
          <UButton type="submit" size="sm" :disabled="!draft.trim()" :label="t('agent.message.update')" />
        </div>
      </form>
      <template v-else>
        <div class="whitespace-pre-wrap break-words rounded-2xl bg-primary/10 px-4 py-3 text-sm leading-relaxed text-highlighted">{{ turn.user.content }}</div>
        <AgentMessageActions
          align="end"
          :when="turn.user.createdAt"
          :text="turn.user.content"
          :busy="busy || turn.running"
          rewritable
          :can-rewrite="saved"
          @edit="startEdit"
          @regenerate="rewrite('regenerate')"
        />
      </template>
    </div>
    <div v-if="turn.assistant || turn.activity.length" class="space-y-3">
      <template v-if="turn.running">
        <div v-if="turn.activity.length" class="mt-2 space-y-2 text-xs text-muted">
          <template v-for="item in turn.activity" :key="item.id">
            <p v-if="item.role === 'reasoning'" class="whitespace-pre-wrap break-words pl-5 text-xs text-muted">{{ item.content }}</p>
            <AgentToolActivity v-else :item="item" :force-open="true" />
          </template>
        </div>
      </template>
      <UCollapsible v-else v-model:open="workOpen" class="text-muted">
        <UButton
          color="neutral"
          variant="link"
          icon="i-lucide-clock-3"
          trailing-icon="i-lucide-chevron-down"
          :label="turn.durationMs !== null ? t('agent.turn.workedFor', { duration: formatAgentDuration(turn.durationMs) }) : t('agent.turn.workDetails')"
          class="px-0"
          :ui="{ leadingIcon: 'size-3.5 text-dimmed', trailingIcon: 'size-3.5 transition-transform group-data-[state=open]:rotate-180' }"
        />
        <template #content>
          <div class="mt-2 space-y-2 text-xs">
          <template v-if="turn.activity.length">
            <template v-for="item in turn.activity" :key="item.id">
              <p v-if="item.role === 'reasoning'" class="whitespace-pre-wrap break-words pl-5 text-xs text-muted">{{ item.content }}</p>
              <AgentToolActivity v-else :item="item" :force-open="false" />
            </template>
          </template>
          <p v-else class="text-dimmed">{{ t('agent.turn.noDetails') }}</p>
          </div>
        </template>
      </UCollapsible>
      <div class="group/message">
        <AgentMarkdown v-if="answer" :content="answer" />
        <AgentMessageActions v-if="!turn.running && turn.assistant" align="start" :when="turn.assistant.createdAt" :text="answer ?? ''" :busy="busy" />
      </div>
      <AgentEmailBatchCard
        v-for="item in turn.activity.filter(entry => entry.role === 'tool' && entry.toolName === 'propose_emails')"
        :key="`${item.id}:emails`"
        :item="item"
        @update="(id, content) => emit('updateItem', id, content)"
      />
      <div v-for="action in turnDraftActions" :key="action.draftId" class="flex flex-wrap items-center justify-end gap-3 text-xs">
        <UButton variant="link" size="xs" :label="t('agent.activity.editDraft')" @click="emit('openDraft', action.draftId)" />
        <UButton size="sm" :disabled="approvingId === action.draftId" :label="action.scheduledAt ? t('agent.activity.schedule') : t('agent.activity.approveSend')" @click="emit('approveDraft', action.draftId, action.revision)" />
      </div>
      <p v-for="{ item, link } in unsubscribeLinks" :key="`${item.id}:link`" class="text-xs">
        <a :href="link" target="_blank" rel="noopener noreferrer" class="break-all font-medium underline">{{ t('agent.action.finishUnsubscribe') }}</a>
      </p>
      <div v-for="{ item, proposal } in pendingActions" :key="`${item.id}:actions`" class="space-y-2 text-xs">
        <template v-if="proposal!.action === 'mcp_call_tool'">
          <p class="break-words font-medium">
            {{ t('agent.mcp.approvalTitle', { server: proposal!.server ?? '', tool: proposal!.tool ?? '' }) }}
          </p>
          <pre class="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-3">{{ JSON.stringify(proposal!.changes, null, 2) }}</pre>
          <div class="flex flex-wrap items-center justify-end gap-3">
            <UButton color="neutral" variant="ghost" size="sm" :disabled="!item.recordId || approvingId === item.id" :label="t('agent.mcp.deny')" @click="emit('approveAction', item, 'deny')" />
            <UButton v-if="proposal!.saved" color="neutral" variant="outline" size="sm" :disabled="!item.recordId || approvingId === item.id" :label="t('agent.mcp.alwaysAllow')" @click="emit('approveAction', item, 'always')" />
            <UButton size="sm" :disabled="!item.recordId || approvingId === item.id" :label="approvingId === item.id ? t('agent.activity.approving') : t('agent.mcp.run')" @click="emit('approveAction', item)" />
          </div>
        </template>
        <template v-else>
        <p v-if="isAgentChangeAction(proposal!.action)" class="font-medium">
          {{ t(`agent.action.${proposal!.action}` as TranslationKey) }}
        </p>
        <ul v-if="proposal!.emails" class="space-y-1">
          <li v-for="email in proposal!.emails" :key="email.id">
            <ULink :to="agentEmailLinkHref(email)" class="text-primary hover:underline">{{ email.subject || t('list.noSubject') }}</ULink>
          </li>
        </ul>
        <pre v-if="proposal!.changes" class="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-3">{{ JSON.stringify(proposal!.changes, null, 2) }}</pre>
        <div class="flex flex-wrap items-center justify-end gap-3">
          <UButton size="sm" :disabled="!item.recordId || approvingId === item.id" :label="approveLabel(proposal!, item)" @click="emit('approveAction', item)" />
        </div>
        </template>
      </div>
    </div>
  </div>
</template>

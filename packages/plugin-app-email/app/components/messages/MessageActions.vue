<script setup lang="ts">
// The reader's toolbar. Actions keep a priority order and the width decides where the overflow
// menu starts. Reply, reply all and forward sit in the reply bar under the message (MessagesReplyBar); `r`
// still replies. Ported from upstream's app-email src/system/components/message-actions/message-actions.tsx.
import { confirmDestructive } from '~/utils/confirm-dialog'
import type { DropdownMenuItem } from '@nuxt/ui'
import type { BulkMessageAction } from '#handlers/api/messages/bulk/types'
import { getPermanentDeleteConfirmText, PartialDeleteError, supportsPermanentDelete } from '#lib/messages/permanent-delete-utils'
import type { Message, MessageDirection } from '~/types/messages'
import { useAutoAdvance, useMessageListVisibility } from '~/composables/messages/useMessageListContext'
import { getVisibleActionCount } from '~/utils/messages/action-overflow-utils'
import {
  blockMessageContact,
  canBlockSenderDomain,
  getBlockErrorKey,
  getSenderDomain,
  confirmTrashWithoutUnsubscribe,
  createTrashSenderRule,
  getMessageActionRedirect,
  getMessageBackHref,
  getMoveMessageActions,
  openUnsubscribeUrl,
  runSingleMessageAction,
} from '~/utils/messages/message-actions-utils'
import type { ReplyableMessage } from '~/utils/messages/types'
import { requestUnsubscribe } from '~/utils/messages/unsubscribe-utils'
import { useConversationNotes } from '~/composables/messages/useConversationNotes'
import { useReplyActions } from '~/composables/messages/useReplyActions'
import { usePromotionMove } from '~/composables/messages/usePromotionMove'
import { canMoveCategory, moveLeavesFolder, moveTargetFor, readerFolderOf } from '#lib/promotions/move-utils'
import { useMailboxFolders } from '~/composables/messages/useMailboxFolders'
import { setConversationLabel, useConversationLabels } from '~/utils/labels/client'

const props = withDefaults(defineProps<{
  messageId: string
  mailboxId: string | null
  senderAddress: string
  direction: MessageDirection
  status: string
  read: boolean
  unsubscribeUrl?: string | null
  subject?: string | null
  bodyText?: string | null
  ownAddress?: string | null
  /** Every address the mailbox can send as; used to drop "me" from reply-all. */
  ownAddresses?: string[]
  /** Recipient and threading headers of the message being acted on. */
  message?: ReplyableMessage
  /** Needed by Forward, which quotes the original header block. */
  messageMeta?: Pick<Message, 'id' | 'subject' | 'createdAt'>
  bodyHtml?: string | null
  /** `promotions`, `primary` or null, for "Move to Promotions / Inbox". */
  category?: string | null
  /** The normalised sender address, for the "Always for <sender>" offer. */
  senderKey?: string | null
}>(), { category: null, senderKey: null, unsubscribeUrl: null, subject: null, bodyText: null, ownAddress: null, ownAddresses: () => [], message: undefined, messageMeta: undefined, bodyHtml: null })

const emit = defineEmits<{ 'update:read': [read: boolean] }>()

type InlineAction = {
  id: string
  label: string
  /** Tooltip variant that names the keyboard shortcut, when shortcuts are on. */
  hint?: string
  icon: string
  onSelect: () => void
  group: 'primary' | 'secondary'
  destructive?: boolean
  /** A count shown on the button, such as the conversation's notes. */
  badge?: number
  /** A menu the button opens instead of running onSelect (Move to, Folders). */
  menu?: DropdownMenuItem[] | DropdownMenuItem[][]
  /** In the overflow menu, listed after Show original instead of first. */
  menuEnd?: boolean
}

const { t } = useLanguage()
const router = useRouter()
const notes = useConversationNotes()
const { showNotice } = useCompose()
const visibility = useMessageListVisibility()
const { shortcutsEnabled } = useShortcuts()
const pendingAction = ref<string | null>(null)
const error = ref<string | null>(null)
const visibleCount = ref(0)
const actionsRef = ref<HTMLDivElement | null>(null)
const sourceOpen = ref(false)
const snoozeOpen = ref(false)
const labelsOpen = ref(false)
// The Folders menu ticks labels on or off (Email 1.0.4, upstream's message-labels-menu.tsx); creating and deleting
// stay in the dialog. The labels load once a menu that holds them opens.
const labelsWanted = ref(false)
watch(() => props.messageId, () => {
  labelsWanted.value = false
})
const mailboxLabels = useMailboxFolders(() => (labelsWanted.value ? props.mailboxId : undefined))
const appliedLabels = useConversationLabels(() => props.messageId, labelsWanted)
const appliedLabelIds = computed(() => new Set(appliedLabels.value.map(label => label.id)))
const labelPending = ref(false)
async function toggleLabel(labelId: string, next: boolean) {
  labelPending.value = true
  try {
    appliedLabels.value = await setConversationLabel(props.messageId, labelId, next)
  }
  catch {
    showNotice(t('label.changeFailed'))
  }
  finally {
    labelPending.value = false
  }
}
const labelMenu = computed<DropdownMenuItem[][]>(() => [
  mailboxLabels.value.map(label => ({
    label: label.name,
    type: 'checkbox' as const,
    slot: 'label' as const,
    labelColor: label.color,
    checked: appliedLabelIds.value.has(label.id),
    disabled: labelPending.value,
    // Stays open so several labels can be ticked.
    onSelect: (event: Event) => event.preventDefault(),
    onUpdateChecked: (next: boolean) => void toggleLabel(label.id, next),
  })),
  [{ label: t('navigation.createFolder'), icon: 'i-lucide-plus', onSelect: () => { labelsOpen.value = true } }],
].filter(group => group.length > 0))
function onMenuOpen(open: boolean) {
  if (open) labelsWanted.value = true
}
const listHref = computed(() => visibility.value.backHref)
const autoAdvance = useAutoAdvance(() => props.messageId)

async function runAction(action: BulkMessageAction, options: { undo?: boolean } = {}) {
  pendingAction.value = action
  error.value = null
  try {
    await runSingleMessageAction(props.messageId, action, options)
    if (action === 'read' || action === 'unread') emit('update:read', action === 'read')
    const redirect = getMessageActionRedirect(action, listHref.value)
    if (redirect) await router.push(autoAdvance() ?? redirect)
  }
  catch {
    error.value = t('actions.error.update')
  }
  finally {
    pendingAction.value = null
  }
}

// In Trash and Spam the delete button removes the message for good, after the user confirms.
const canDeleteForever = computed(() => supportsPermanentDelete(props.status))
async function deleteForever() {
  if (!(await confirmDestructive(getPermanentDeleteConfirmText(1, t)))) return
  pendingAction.value = 'delete'
  error.value = null
  try {
    await runSingleMessageAction(props.messageId, 'delete')
    await router.push(autoAdvance() ?? getMessageBackHref(props.direction, props.status))
    pendingAction.value = null
  }
  catch (deleteError) {
    error.value = deleteError instanceof PartialDeleteError ? t('actions.error.deleteSkipped') : t('actions.error.delete')
    pendingAction.value = null
  }
}

const { handleReply, pending: replyPending, error: replyError } = useReplyActions(() => ({
  mailboxId: props.mailboxId,
  senderAddress: props.senderAddress,
  direction: props.direction,
  subject: props.subject,
  bodyText: props.bodyText,
  bodyHtml: props.bodyHtml,
  ownAddress: props.ownAddress,
  ownAddresses: props.ownAddresses,
  message: props.message,
  messageMeta: props.messageMeta,
}))

async function onUnsubscribe() {
  error.value = null
  if (props.unsubscribeUrl) {
    pendingAction.value = 'unsubscribe'
    try {
      const result = await requestUnsubscribe(props.messageId)
      if (result.method === 'link') {
        openUnsubscribeUrl(result.url)
        showNotice(t('actions.unsubscribeLinkOpened'))
      }
      else if (result.method === 'mailto') {
        showNotice(t('actions.unsubscribeEmailSent'))
      }
      else {
        showNotice(t('actions.unsubscribed'))
      }
    }
    catch {
      openUnsubscribeUrl(props.unsubscribeUrl)
    }
    finally {
      pendingAction.value = null
    }
    return
  }
  if (!(await confirmTrashWithoutUnsubscribe())) return
  pendingAction.value = 'unsubscribe'
  if (!props.mailboxId) {
    error.value = t('actions.error.trashRule')
    pendingAction.value = null
    return
  }
  try {
    await createTrashSenderRule({ mailboxId: props.mailboxId, senderAddress: props.senderAddress })
    await runAction('trash', { undo: false })
  }
  catch {
    error.value = t('actions.error.trashRule')
    pendingAction.value = null
  }
}

async function onBlockContact() {
  error.value = null
  if (!props.mailboxId) {
    error.value = t('message.error.block')
    return
  }
  pendingAction.value = 'block'
  try {
    await blockMessageContact({ mailboxId: props.mailboxId, senderAddress: props.senderAddress })
    await runSingleMessageAction(props.messageId, 'trash', { undo: false })
    await router.push(autoAdvance() ?? listHref.value)
  }
  catch (blockError) {
    error.value = blockError instanceof Error ? blockError.message : t('message.error.block')
  }
  finally {
    pendingAction.value = null
  }
}

async function onBlockDomain() {
  error.value = null
  const domain = getSenderDomain(props.senderAddress)
  if (!props.mailboxId || !domain) {
    error.value = t('message.error.block')
    return
  }
  if (!await confirmDestructive(t('message.blockDomainConfirm', { domain }))) return
  pendingAction.value = 'block'
  try {
    await blockMessageContact({ mailboxId: props.mailboxId, senderAddress: props.senderAddress, scope: 'domain' })
    await runSingleMessageAction(props.messageId, 'trash', { undo: false })
    await router.push(autoAdvance() ?? listHref.value)
  }
  catch (blockError) {
    error.value = t(getBlockErrorKey(blockError))
  }
  finally {
    pendingAction.value = null
  }
}

async function onUnsubscribeDeleteAll() {
  error.value = null
  pendingAction.value = 'unsubscribe'
  try {
    const preview = await requestUnsubscribe(props.messageId, { action: 'unsubscribe_and_trash', previewOnly: true })
    const count = 'preview' in preview ? preview.preview.count : 0
    if (!(await confirmDestructive(t('actions.unsubscribeDeleteConfirm', { count })))) return
    const result = await requestUnsubscribe(props.messageId, { action: 'unsubscribe_and_trash' })
    if (result.method === 'link') openUnsubscribeUrl(result.url)
    showNotice(t('actions.unsubscribeTrashDone', { count: result.trashedCount ?? 0 }))
  }
  catch {
    error.value = t('actions.unsubscribeFailed')
  }
  finally {
    pendingAction.value = null
  }
}

useHotkeys(() => [
  { key: 'e', label: t('shortcut.archiveMessage'), category: 'Actions', action: () => props.status !== 'archived' && void runAction('archive') },
  { key: 'y', label: t('shortcut.archiveMessage'), category: 'Actions', action: () => props.status !== 'archived' && void runAction('archive') },
  { key: '#', label: t('shortcut.moveToTrash'), category: 'Actions', action: () => props.status !== 'trash' && void runAction('trash') },
  { key: 'r', label: t('shortcut.replyToMessage'), category: 'Composing', action: () => void handleReply('reply') },
  { key: '!', label: t('shortcut.reportSpam'), category: 'Actions', action: () => props.status !== 'spam' && props.direction === 'inbound' && void runAction('spam') },
  { key: 'u', label: t('shortcut.backToList'), category: 'Navigation', action: () => router.back() },
], { enabled: shortcutsEnabled })

const disabled = computed(() => pendingAction.value !== null || replyPending.value)

const inlineActions = computed<InlineAction[]>(() => {
  const actions: InlineAction[] = []
  const { status, direction } = props
  if (status !== 'archived') {
    actions.push({ id: 'archive', label: t('common.archive'), hint: t('actions.archiveHint'), icon: 'i-lucide-archive', onSelect: () => void runAction('archive'), group: 'primary' })
  }
  else if (direction === 'inbound') {
    actions.push({ id: 'unarchive', label: t('common.unarchive'), icon: 'i-lucide-archive-restore', onSelect: () => void runAction('inbox'), group: 'primary' })
  }
  if (direction === 'inbound') {
    actions.push(status === 'spam'
      ? { id: 'notSpam', label: t('common.notSpam'), icon: 'i-lucide-shield-check', onSelect: () => void runAction('inbox'), group: 'primary' }
      : { id: 'spam', label: t('common.reportSpam'), hint: t('actions.reportSpamHint'), icon: 'i-lucide-shield-alert', onSelect: () => void runAction('spam'), group: 'primary' })
  }
  actions.push({
    id: canDeleteForever.value ? 'deleteForever' : 'trash',
    label: canDeleteForever.value ? t('common.deleteForever') : t('actions.moveToTrash'),
    hint: canDeleteForever.value ? undefined : t('actions.moveToTrashHint'),
    icon: 'i-lucide-trash-2',
    onSelect: () => (canDeleteForever.value ? void deleteForever() : void runAction('trash')),
    group: 'primary',
    destructive: canDeleteForever.value,
  })
  actions.push({
    id: 'move',
    label: t('common.moveTo'),
    icon: 'i-lucide-folder-input',
    onSelect: () => {},
    menu: getMoveMessageActions(status, direction).map(item => ({ label: t(item.labelKey), icon: item.icon, onSelect: () => void runAction(item.action) })),
    group: 'secondary',
    menuEnd: true,
  })
  actions.push(props.read
    ? { id: 'unread', label: t('common.markUnread'), icon: 'i-lucide-mail', onSelect: () => void runAction('unread'), group: 'secondary' }
    : { id: 'read', label: t('common.markRead'), icon: 'i-lucide-mail-open', onSelect: () => void runAction('read'), group: 'secondary' })
  if (props.mailboxId) {
    actions.push({ id: 'labels', label: t('navigation.folders'), icon: 'i-lucide-tag', onSelect: () => { labelsOpen.value = true }, menu: labelMenu.value, group: 'secondary', menuEnd: true })
  }
  if (notes) {
    const noteCount = notes.notes.value.length
    actions.push({
      id: 'notes',
      label: noteCount > 0 ? t('note.count', { count: noteCount }) : t('note.add'),
      icon: 'i-lucide-notebook-pen',
      badge: noteCount,
      onSelect: () => (notes.open.value ? (notes.open.value = false) : notes.startNote()),
      group: 'secondary',
    })
  }
  return actions
})

const dividerIndex = computed(() => inlineActions.value.findIndex((action, index) => index > 0 && action.group !== inlineActions.value[index - 1]!.group))
const shownActions = computed(() => inlineActions.value.slice(0, visibleCount.value))
const overflowActions = computed(() => inlineActions.value.slice(visibleCount.value))

function updateVisibleCount() {
  const row = actionsRef.value
  if (!row) return
  const next = getVisibleActionCount({ availableWidth: row.clientWidth, groups: inlineActions.value.map(action => action.group) })
  if (visibleCount.value !== next) visibleCount.value = next
}
let observer: ResizeObserver | null = null
onMounted(() => {
  if (typeof ResizeObserver === 'undefined' || !actionsRef.value) return
  observer = new ResizeObserver(updateVisibleCount)
  observer.observe(actionsRef.value)
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => inlineActions.value.map(action => action.id).join(','), () => nextTick(updateVisibleCount), { immediate: true })

// "Move to Promotions / Inbox" exists only where Promotions is on and the user has full access; off mailboxes see no change.
const route = useRoute()
const { selectedMailbox, mailboxes, isLoading: mailboxesLoading } = useSelectedMailbox()
const { counts } = useMessageCounts(() => selectedMailbox.value?.id, () => !mailboxesLoading.value)
const { moveMessagesToCategory } = usePromotionMove()
const promotionMode = computed(() => (props.mailboxId ? counts.value.promotionModes?.[props.mailboxId] : undefined))
const readerFolder = computed(() => readerFolderOf(route.path))
const canMoveToCategory = computed(() => !!props.mailboxId && readerFolder.value !== 'other' && canMoveCategory({
  mode: promotionMode.value,
  permission: mailboxes.value.find(mailbox => mailbox.id === props.mailboxId)?.permission,
  direction: props.direction,
  status: props.status,
}))
const categoryTarget = computed(() => moveTargetFor(props.category))

async function onMoveCategory() {
  const target = categoryTarget.value
  pendingAction.value = 'category'
  try {
    const summary = await moveMessagesToCategory({ messageIds: [props.messageId], target, mailboxId: props.mailboxId, senderAddress: props.senderKey })
    if (summary.moved > 0 && moveLeavesFolder(readerFolder.value, target, promotionMode.value)) await router.push(autoAdvance() ?? listHref.value)
  }
  finally {
    pendingAction.value = null
  }
}

const menuItems = computed<DropdownMenuItem[][]>(() => {
  const { direction, status, unsubscribeUrl } = props
  const groups: DropdownMenuItem[][] = []
  const toItem = (action: InlineAction): DropdownMenuItem => ({ label: action.label, icon: action.icon, color: action.destructive ? 'error' : undefined, onSelect: action.onSelect, children: action.menu })
  // Move to and Folders keep their place at the end of the menu, below Show original (a353866, 34d60d5).
  const overflowStart = overflowActions.value.filter(action => !action.menuEnd)
  const overflowEnd = overflowActions.value.filter(action => action.menuEnd)
  if (overflowStart.length > 0) groups.push(overflowStart.map(toItem))
  const sender: DropdownMenuItem[] = []
  if (direction === 'inbound' && status === 'received') sender.push({ label: t('common.snooze'), icon: 'i-lucide-clock', onSelect: () => { snoozeOpen.value = true } })
  if (canMoveToCategory.value) {
    const toInbox = categoryTarget.value === 'inbox'
    sender.push({ label: toInbox ? t('promotions.move.toInbox') : t('promotions.move.toPromotions'), icon: toInbox ? 'i-lucide-inbox' : 'i-lucide-tag', disabled: disabled.value, onSelect: () => void onMoveCategory() })
  }
  if (direction === 'inbound') {
    sender.push({ label: t('actions.unsubscribe'), icon: 'i-lucide-bell-off', disabled: !unsubscribeUrl && status === 'trash', onSelect: () => void onUnsubscribe() })
    if (unsubscribeUrl) sender.push({ label: t('actions.unsubscribeDeleteAll'), icon: 'i-lucide-ban', disabled: status === 'trash' || status === 'spam', onSelect: () => void onUnsubscribeDeleteAll() })
    sender.push({ label: t('message.blockContact'), icon: 'i-lucide-ban', onSelect: () => void onBlockContact() })
    if (canBlockSenderDomain(props.senderAddress)) sender.push({ label: t('message.blockDomain'), icon: 'i-lucide-ban', onSelect: () => void onBlockDomain() })
  }
  if (sender.length) groups.push(sender)
  groups.push([{ label: t('message.showOriginal'), icon: 'i-lucide-file-code-2', onSelect: () => { sourceOpen.value = true } }])
  if (overflowEnd.length > 0) groups.push(overflowEnd.map(toItem))
  return groups
})
</script>

<template>
  <div class="ml-4 flex min-w-0 flex-1 items-center gap-2 text-toned">
    <span v-if="error ?? replyError" role="alert" class="text-xs text-error">{{ error ?? replyError }}</span>
    <div ref="actionsRef" class="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
      <template v-for="(action, index) in shownActions" :key="action.id">
        <span v-if="index === dividerIndex" class="mx-2 h-5 w-px shrink-0 bg-accented/60" aria-hidden="true" />
        <UDropdownMenu v-if="action.menu" :items="action.menu" :content="{ align: 'start', sideOffset: 6, collisionPadding: 8 }" :ui="{ content: 'w-56 max-h-96' }" @update:open="open => action.id === 'labels' && onMenuOpen(open)">
          <template #label-leading="{ item }">
            <UIcon name="i-lucide-tag" class="size-4 shrink-0" :style="{ color: (item as { labelColor?: string }).labelColor }" />
          </template>
          <UTooltip :text="action.label">
            <UButton
              color="neutral"
              variant="ghost"
              size="sm"
              square
              class="size-8 shrink-0 justify-center rounded-full"
              :icon="action.icon"
              :aria-label="action.label"
              :disabled="disabled"
            />
          </UTooltip>
        </UDropdownMenu>
        <UTooltip v-else :text="action.hint && shortcutsEnabled ? action.hint : action.label">
          <UButton
            :color="action.destructive ? 'error' : 'neutral'"
            variant="ghost"
            size="sm"
            square
            class="relative size-8 shrink-0 justify-center rounded-full"
            :icon="action.icon"
            :aria-label="action.label"
            :disabled="disabled"
            @click="action.onSelect"
          >
            <template v-if="action.badge" #trailing>
              <span aria-hidden="true" class="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] leading-4 font-semibold text-inverted">{{ action.badge }}</span>
            </template>
          </UButton>
        </UTooltip>
      </template>
      <UDropdownMenu :items="menuItems" :content="{ align: 'end', sideOffset: 6, collisionPadding: 8 }" :ui="{ content: 'w-56 max-h-96' }" @update:open="open => overflowActions.some(action => action.id === 'labels') && onMenuOpen(open)">
        <template #label-leading="{ item }">
          <UIcon name="i-lucide-tag" class="size-4 shrink-0" :style="{ color: (item as { labelColor?: string }).labelColor }" />
        </template>
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          square
          class="size-8 shrink-0 justify-center rounded-full"
          icon="i-lucide-ellipsis-vertical"
          :aria-label="t('common.moreActions')"
          :title="t('common.moreActions')"
          :disabled="disabled"
        />
      </UDropdownMenu>
    </div>
    <MessagesMessageSourceDialog v-model:open="sourceOpen" :message-id="messageId" />
    <MessagesSnoozeModal v-model:open="snoozeOpen" :message-id="messageId" />
    <LabelsMessageLabelsDialog v-if="mailboxId" v-model:open="labelsOpen" :message-id="messageId" :mailbox-id="mailboxId" />
  </div>
</template>

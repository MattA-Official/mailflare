<script setup lang="ts">
// A folder's message list: selection, bulk actions, pagination, the unread filter and emptying
// Trash or Spam. Ported from message-folder-page.tsx. In the split view it is the compact list
// beside the reader; otherwise it fills the page.
import { alertDialog, confirmDestructive } from '~/utils/confirm-dialog'
import { useMediaQuery } from '@vueuse/core'
import { canMoveCategory } from '#lib/promotions/move-utils'
import { hasActivePromotions, mergeUnreadDeltas, negateUnreadDeltas, unreadDeltas, type UnreadDeltas } from '#lib/promotions/ui-utils'
import type { BulkMessageAction } from '#handlers/api/messages/bulk/types'
import {
  getEmptyFolderConfirmText,
  getEmptyFolderLabel,
  getPermanentDeleteConfirmText,
  getPermanentDeleteFolderLabel,
  PartialDeleteError,
  supportsPermanentDelete,
} from '#lib/messages/permanent-delete-utils'
import { useConversationView } from '~/composables/messages/useConversationView'
import { useMessageListState, useReadingLayoutState } from '~/composables/messages/useMessageListContext'
import {
  emptyMessageFolder,
  formatEmailPageTitle,
  getMailboxAddress,
  getUnreadFlipCount,
  runBulkMessageAction,
} from '~/utils/messages/list-utils'
import { dispatchMessageCountsDelta } from '~/utils/messages/row-actions-utils'
import { getEmptyPageOffset } from '~/utils/messages/page-offset'
import type { Message } from '~/types/messages'
import type { MessageFolderConfig, RowMessageAction, SelectedMessage } from '~/utils/messages/types'
import { setConversationLabel } from '~/utils/labels/client'

const pageSize = 25

const props = withDefaults(defineProps<{
  config: MessageFolderConfig
  compact?: boolean
  /** Above the reader instead of beside it. */
  stacked?: boolean
  selectedMessageId?: string
}>(), { compact: false, stacked: false, selectedMessageId: undefined })

const { t } = useLanguage()
const { menuInReader } = useReadingLayoutState()
const settingsLink = useSettingsLink()
const title = computed(() => (props.config.titleKey ? t(props.config.titleKey) : props.config.title))
const { selectedMailbox, mailboxes: accessibleMailboxes, isLoading: mailboxesLoading } = useSelectedMailbox()
const { query } = useMailSearch()
const isMobile = useMediaQuery('(max-width: 767px)')
const isDesktop = useMediaQuery('(min-width: 1024px)')
// Coarse touch screens get no hover pill; their rows swipe instead.
const hasHover = useMediaQuery('(hover: hover) and (pointer: fine)')
const compactRowActions = computed(() => props.compact && isDesktop.value && hasHover.value)
const router = useRouter()
const listState = useMessageListState()
const usesSharedListState = listState !== null
const offset = listState?.offset ?? ref(0)
const selectedMessages = listState?.selectedMessages ?? ref<SelectedMessage[]>([])
const unreadOnly = listState?.unreadOnly ?? ref(false)
const pendingBulkAction = ref(false)
const emptyingFolder = ref(false)
const actionError = ref<string | null>(null)
const openingMessageId = ref<string | null>(null)
let openingTimer: number | null = null
const [conversationView] = useConversationView()
const visibleOpeningMessageId = computed(() => (openingMessageId.value === props.selectedMessageId ? null : openingMessageId.value))

function markMessageOpening(messageId: string) {
  openingMessageId.value = messageId
  if (openingTimer) window.clearTimeout(openingTimer)
  openingTimer = window.setTimeout(() => {
    openingMessageId.value = null
  }, 3000)
}

const grouped = computed(() => conversationView.value && props.config.folder !== 'drafts')
const { messages, isLoading, total, messageTotal, limit } = useMessages(
  () => props.config.folder,
  () => selectedMailbox.value?.id,
  () => ({
    query: query.value,
    limit: pageSize,
    offset: offset.value,
    read: unreadOnly.value ? 'unread' : 'all',
    group: grouped.value ? 'thread' : undefined,
    labelId: props.config.labelId,
  }),
  () => !mailboxesLoading.value,
  () => props.config.folderId,
)
const { counts, isLoading: countsLoading } = useMessageCounts(() => selectedMailbox.value?.id, () => !mailboxesLoading.value)
// Only received mail in Inbox or Promotions moves between them, in mailboxes with Promotions on that the user manages.
function canMovePromotions(message: Message) {
  return (props.config.folder === 'promotions' || (props.config.folder === 'inbox' && !props.config.folderId)) && canMoveCategory({
    mode: counts.value.promotionModes?.[message.mailboxId ?? ''],
    permission: accessibleMailboxes.value.find(mailbox => mailbox.id === message.mailboxId)?.permission,
    direction: message.direction,
    status: message.status,
  })
}
// Promotions with every mailbox off is empty by design; say so and point at the setting.
const promotionsOff = computed(() => props.config.folder === 'promotions' && !mailboxesLoading.value && !countsLoading.value && !hasActivePromotions(counts.value.promotionModes))
const hasActiveFilters = computed(() => !!query.value.trim())
const labelKey = computed(() => props.config.labelId ?? props.config.folderId)
const folderCount = computed(() => (labelKey.value
  ? counts.value.customFolders[labelKey.value]
  : counts.value.folders[props.config.folder]))
const titleTotal = computed(() => folderCount.value?.total ?? total.value)
const titleUnread = computed(() => folderCount.value?.unread ?? 0)
const mailboxAddress = computed(() => getMailboxAddress(selectedMailbox.value))
const currentAccountName = computed(() => selectedMailbox.value?.displayName ?? selectedMailbox.value?.localPart)
const selectedIds = computed(() => selectedMessages.value.map(message => message.id))
const hasUnreadSelection = computed(() => selectedMessages.value.some(message => !message.read))
const allVisibleSelected = computed(() => messages.value.length > 0 && messages.value.every(message => selectedIds.value.includes(message.id)))
const compactRows = computed(() => props.compact || isMobile.value)

// In conversation view a row stands for every message of its thread in this folder, so actions and
// drags carry all of them.
function rowMessageIds(message: Pick<Message, 'id' | 'threadMessageIds'>) {
  return message.threadMessageIds ?? [message.id]
}
function expandSelectedIds(ids: string[]) {
  return ids.flatMap(id => rowMessageIds(messages.value.find(message => message.id === id) ?? { id }))
}

// A split-layout list keeps this state in MessagesSplitLayout, which resets it when the list view
// changes. Standalone lists (drafts) own it here.
if (!usesSharedListState) {
  watch(() => [query.value, selectedMailbox.value?.id, props.config.folder, props.config.folderId, props.config.labelId, unreadOnly.value, grouped.value], () => {
    offset.value = 0
    selectedMessages.value = []
  })
}

watch(offset, () => {
  selectedMessages.value = []
})

// The split layout keeps this list mounted beside the open message, whose page sets the title then.
useHead({
  title: () => {
    if (props.compact) return undefined
    return mailboxesLoading.value
      ? title.value
      : formatEmailPageTitle({
          location: title.value,
          inbox: props.config.folder === 'inbox' && !props.config.folderId && !props.config.labelId,
          total: titleTotal.value,
          unread: titleUnread.value,
          emailAddress: mailboxAddress.value,
        })
  },
})

watch([messages, isLoading], () => {
  if (isLoading.value) return
  const remaining = selectedMessages.value.filter(item => messages.value.some(message => message.id === item.id))
  if (remaining.length !== selectedMessages.value.length) selectedMessages.value = remaining
})

watch([isLoading, offset, () => messages.value.length, total, limit], () => {
  if (isLoading.value || messages.value.length > 0) return
  const nextOffset = getEmptyPageOffset(offset.value, total.value, limit.value)
  if (nextOffset !== null) offset.value = nextOffset
})

function isSelectionRead(message: Message) {
  return message.read && !(message.threadUnread ?? 0)
}

/** Where a shift-click range starts: the last row opened or ticked (upstream d813816). */
let rangeAnchor: string | undefined = props.selectedMessageId
watch(() => props.selectedMessageId, (id) => {
  if (id) rangeAnchor = id
})

function updateSelectedMessage(messageId: string, selected: boolean, range = false) {
  const list = messages.value
  const index = list.findIndex(item => item.id === messageId)
  if (index === -1) return
  const anchor = range ? list.findIndex(item => item.id === rangeAnchor) : -1
  const rows = anchor === -1 ? [list[index]!] : list.slice(Math.min(anchor, index), Math.max(anchor, index) + 1)
  rangeAnchor = messageId
  const next = new Map(selectedMessages.value.map(item => [item.id, item]))
  for (const message of rows) {
    if (!selected) next.delete(message.id)
    else if (!next.has(message.id)) next.set(message.id, { id: message.id, read: isSelectionRead(message) })
  }
  selectedMessages.value = Array.from(next.values())
}

function toggleAllVisible(selected: boolean) {
  const visibleIds = new Set(messages.value.map(message => message.id))
  if (!selected) {
    selectedMessages.value = selectedMessages.value.filter(message => !visibleIds.has(message.id))
    return
  }
  const next = new Map(selectedMessages.value.map(message => [message.id, message]))
  for (const message of messages.value) next.set(message.id, { id: message.id, read: isSelectionRead(message) })
  selectedMessages.value = Array.from(next.values())
}

const permanentDeleteFolder = computed(() => (!props.config.folderId && supportsPermanentDelete(props.config.folder) ? props.config.folder : null))
const emptyFolderLabel = computed(() => (permanentDeleteFolder.value ? getEmptyFolderLabel(permanentDeleteFolder.value, t) : ''))

async function emptyFolder() {
  const folder = permanentDeleteFolder.value
  const mailboxId = selectedMailbox.value?.id
  if (!folder || !mailboxId) return
  if (!(await confirmDestructive(getEmptyFolderConfirmText(folder, titleTotal.value, t)))) return
  emptyingFolder.value = true
  try {
    await emptyMessageFolder(mailboxId, folder)
    offset.value = 0
  }
  catch (error) {
    console.error(error)
    void alertDialog(t('list.emptyFailed', { folder: getPermanentDeleteFolderLabel(folder, t) }))
  }
  finally {
    emptyingFolder.value = false
  }
}

let actionErrorTimer: ReturnType<typeof setTimeout> | null = null
watch(actionError, (value) => {
  if (actionErrorTimer) clearTimeout(actionErrorTimer)
  if (!value) return
  actionErrorTimer = setTimeout(() => {
    actionError.value = null
  }, 6000)
})
onBeforeUnmount(() => {
  if (actionErrorTimer) clearTimeout(actionErrorTimer)
  if (openingTimer) window.clearTimeout(openingTimer)
})

function errorMessage(error: unknown) {
  return error instanceof PartialDeleteError ? t('actions.error.deleteSkipped') : t('actions.error.update')
}

async function runSelectedActionReportingErrors(action: BulkMessageAction, folderId?: string) {
  actionError.value = null
  try {
    await runSelectedAction(action, folderId)
  }
  catch (error) {
    actionError.value = errorMessage(error)
  }
}

async function runSelectedAction(action: BulkMessageAction, folderId?: string) {
  const ids = selectedIds.value
  if (ids.length === 0) return
  if (action === 'delete' && !(await confirmDestructive(getPermanentDeleteConfirmText(expandSelectedIds(ids).length, t)))) return
  // A label goes on the conversation; the mail stays where it is.
  if (action === 'folder' && folderId) {
    pendingBulkAction.value = true
    try {
      await Promise.all(expandSelectedIds(ids).map(id => setConversationLabel(id, folderId, true)))
      selectedMessages.value = []
    }
    finally {
      pendingBulkAction.value = false
    }
    return
  }

  pendingBulkAction.value = true
  const previousMessages = messages.value
  const readValue = action === 'read' ? true : action === 'unread' ? false : null
  const countsDelta = readValue === null
    ? null
    : messages.value
        .filter(message => ids.includes(message.id))
        .reduce<UnreadDeltas | null>((total, message) => mergeUnreadDeltas(total, unreadDeltas(
          { folder: props.config.folder, folderId: props.config.folderId, mode: counts.value.promotionModes?.[message.mailboxId ?? ''], category: message.category },
          getUnreadFlipCount(message, readValue) * (readValue ? -1 : 1),
        )), null)
  if (readValue !== null) {
    messages.value = messages.value.map(message => (ids.includes(message.id)
      ? { ...message, read: readValue, ...(message.threadMessageIds ? { threadUnread: readValue ? 0 : message.threadMessageIds.length } : {}) }
      : message))
    selectedMessages.value = selectedMessages.value.map(message => ({ ...message, read: readValue }))
    if (countsDelta) dispatchMessageCountsDelta(countsDelta)
  }
  try {
    await runBulkMessageAction(expandSelectedIds(ids), action, true, folderId)
    selectedMessages.value = []
  }
  catch (error) {
    if (readValue !== null) {
      messages.value = previousMessages
      if (countsDelta) dispatchMessageCountsDelta(negateUnreadDeltas(countsDelta)!)
    }
    throw error
  }
  finally {
    pendingBulkAction.value = false
  }
}

/** Whether the action takes the row out of the folder that is on screen. */
function removesMessageFromFolder(action: RowMessageAction) {
  if (action === 'archive' || action === 'trash') return true
  if (action === 'inbox') return ['archived', 'spam', 'trash'].includes(props.config.folder) || !!props.config.folderId
  if (action === 'delete') return props.config.folder === 'trash' || props.config.folder === 'spam'
  return false
}

// Row actions can resolve after the reader has moved on, so these compare against the message that
// is open when they finish, not the one that was open when the request began.
function closeReaderFor(messageIds: string[]) {
  const openId = props.selectedMessageId
  if (openId && messageIds.includes(openId)) void router.push(props.config.hrefPrefix)
}

function onSnoozeChange(messageId: string, snoozed: boolean) {
  const removesOpenMessage = snoozed
    ? props.config.folder === 'inbox' && !props.config.folderId
    : props.config.folder === 'snoozed'
  if (removesOpenMessage) closeReaderFor([messageId])
}

async function onRowAction(messageId: string, action: RowMessageAction) {
  actionError.value = null
  try {
    const affectedIds = expandSelectedIds([messageId])
    const result = await runBulkMessageAction(affectedIds, action, action !== 'read' && action !== 'unread')
    if (removesMessageFromFolder(action)) closeReaderFor(affectedIds)
    return result
  }
  catch (error) {
    actionError.value = errorMessage(error)
    throw error
  }
}

function dragIdsFor(messageId: string) {
  return expandSelectedIds(selectedIds.value.includes(messageId) ? selectedIds.value : [messageId])
}
</script>

<template>
  <!-- Keyed so the resizable width is set up afresh when the list switches between full width and
       beside a message; the list's state lives in this component and survives the switch. -->
  <UDashboardPanel
    :id="compact ? 'message-list' : `folder-${config.folderId ?? config.folder}`"
    :key="stacked ? 'stacked' : compact ? 'compact' : 'full'"
    :resizable="compact && !stacked"
    :default-size="compact && !stacked ? 24 : undefined"
    :min-size="compact ? 16 : undefined"
    :max-size="compact ? 60 : undefined"
    :ui="{ body: 'p-0 sm:p-0 gap-0 overscroll-contain max-md:pb-20', root: stacked ? 'min-h-0 w-full flex-none lg:not-last:border-e-0' : compact ? 'max-lg:hidden' : undefined }"
  >
    <template #header>
      <AppNavbar v-if="!compact || stacked" :title="title" search />
      <!-- The search box keeps a desktop minimum width that does not fit the narrow list beside the reader. -->
      <AppNavbar v-else banner>
        <div class="flex min-w-0 flex-1 [&_.lg\:min-w-96]:min-w-0">
          <AppHeaderSearch />
        </div>
      </AppNavbar>
      <div class="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-default" :class="compact ? 'px-4' : 'px-4.5 md:px-6'">
        <h2 v-if="selectedMessageId" class="sr-only">{{ title }}</h2>
        <h1 v-else class="sr-only">{{ title }}</h1>
        <div class="flex w-full min-w-0 items-center gap-3">
          <UTooltip :text="t('list.selectAll')">
            <UCheckbox
              :model-value="allVisibleSelected"
              :disabled="messages.length === 0"
              :aria-label="t('list.selectAll')"
              @update:model-value="toggleAllVisible($event === true)"
            />
          </UTooltip>
          <MessagesListRefreshButton v-if="!compact" :disabled="mailboxesLoading" @error="actionError = t('list.refreshFailed')" />
          <MessagesBulkToolbar
            v-if="selectedIds.length > 0 && !compact"
            :selected-count="selectedIds.length"
            :has-unread-selection="hasUnreadSelection"
            :pending="pendingBulkAction"
            :folder="config.folderId ? undefined : config.folder"
            @action="runSelectedActionReportingErrors"
            @clear-selection="selectedMessages = []"
          />
          <p v-else-if="compact || isMobile" aria-hidden="true" class="flex min-w-0 items-center gap-2 pl-1 font-semibold text-highlighted">
            <span class="truncate">{{ title }}</span>
            <span v-if="messageTotal > 0" class="text-xs font-normal text-muted">{{ messageTotal }}</span>
          </p>
        </div>
        <div v-if="selectedIds.length === 0 || compact" class="flex items-center gap-1 text-muted">
          <!-- Upstream 06ffa4a: the count of messages, not the page range. -->
          <span v-if="!compact && !isMobile && !(isLoading && messageTotal === 0)" class="whitespace-nowrap text-xs">{{ messageTotal === 1 ? t('list.totalOne') : t('list.total', { total: messageTotal }) }}</span>
          <MessagesListRefreshButton v-if="compact" :disabled="mailboxesLoading" @error="actionError = t('list.refreshFailed')" />
          <UTooltip :text="t('list.previousPage')">
            <UButton
              icon="i-lucide-chevron-left"
              color="neutral"
              variant="ghost"
              size="sm"
              square
              :disabled="offset === 0 || isLoading"
              :aria-label="t('list.previousPage')"
              @click="offset = Math.max(offset - limit, 0)"
            />
          </UTooltip>
          <UTooltip :text="t('list.nextPage')">
            <UButton
              icon="i-lucide-chevron-right"
              color="neutral"
              variant="ghost"
              size="sm"
              square
              :disabled="offset + messages.length >= total || isLoading"
              :aria-label="t('list.nextPage')"
              @click="offset = offset + limit"
            />
          </UTooltip>
          <UTooltip v-if="config.folder === 'inbox'" :text="unreadOnly ? t('list.showingUnread') : t('list.showUnreadOnly')">
            <UButton
              icon="i-lucide-list-filter"
              :color="unreadOnly ? 'primary' : 'neutral'"
              :variant="unreadOnly ? 'soft' : 'ghost'"
              size="sm"
              square
              :aria-label="t('list.showUnreadOnly')"
              :aria-pressed="unreadOnly"
              @click="unreadOnly = !unreadOnly"
            />
          </UTooltip>
          <UTooltip v-if="permanentDeleteFolder" :text="emptyFolderLabel">
            <UButton
              icon="i-lucide-trash-2"
              color="error"
              variant="ghost"
              size="sm"
              class="text-xs font-medium"
              :aria-label="emptyFolderLabel"
              :disabled="emptyingFolder || isLoading || total === 0"
              @click="emptyFolder"
            >
              <span v-if="!compact" class="whitespace-nowrap max-md:hidden">{{ emptyingFolder ? t('list.emptying') : emptyFolderLabel }}</span>
            </UButton>
          </UTooltip>
        </div>
        <MessagesReadingLayoutMenu v-if="isDesktop && !menuInReader" />
      </div>
      <UAlert v-if="actionError" role="alert" color="error" variant="subtle" :title="actionError" class="shrink-0 rounded-none px-6 py-2" />
    </template>

    <template #body>
      <MessagesDueFollowUps v-if="config.folder === 'inbox' && !config.folderId && !config.labelId && offset === 0 && !mailboxesLoading" :mailbox-id="selectedMailbox?.id" />
      <div role="list" :aria-label="title" class="divide-y divide-default">
        <MessagesListRow
          v-for="message in messages"
          :key="message.id"
          :message="message"
          :config="config"
          :selected="selectedIds.includes(message.id)"
          :active="message.id === selectedMessageId"
          :opening="message.id === visibleOpeningMessageId"
          :compact="compactRows"
          :current-account-name="currentAccountName"
          :drag-message-ids="dragIdsFor(message.id)"
          :on-message-action="onRowAction"
          :show-compact-row-actions="compactRowActions"
          :promotion-mode="counts.promotionModes?.[message.mailboxId ?? '']"
          :can-move-promotions="canMovePromotions(message)"
          @snooze-change="onSnoozeChange"
          @opening="rangeAnchor = message.id; markMessageOpening(message.id)"
          @selected-change="updateSelectedMessage"
        />
      </div>
      <div v-if="isLoading && messages.length === 0" class="space-y-px" aria-hidden="true">
        <div v-for="index in 8" :key="index" class="flex items-center gap-3 px-6 py-3">
          <USkeleton class="size-4" />
          <USkeleton class="h-4 w-40" />
          <USkeleton class="h-4 flex-1" />
        </div>
      </div>
      <UEmpty
        v-if="!isLoading && messages.length === 0 && promotionsOff && !hasActiveFilters"
        variant="naked"
        icon="i-lucide-tag"
        :title="t('folder.empty.promotionsOff')"
        :actions="[{ label: t('folder.empty.promotionsOffLink'), to: settingsLink('inbox/subscriptions'), color: 'neutral', variant: 'outline' }]"
        class="py-16"
      />
      <UEmpty
        v-else-if="!isLoading && messages.length === 0"
        variant="naked"
        :icon="hasActiveFilters ? 'i-lucide-search-x' : 'i-lucide-inbox'"
        :title="hasActiveFilters ? t('list.noMatch') : config.emptyTextKey ? t(config.emptyTextKey) : config.emptyText"
        class="py-16"
      />
    </template>
  </UDashboardPanel>
</template>

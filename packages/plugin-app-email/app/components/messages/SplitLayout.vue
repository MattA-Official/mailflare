<script setup lang="ts">
// The parent route of every folder: the list on its own, beside the open message (`columns`) or above
// it (`split`), as the reading layout menu chooses. Ported from message-split-layout.tsx and
// MessageDetailNavigationProvider in message-detail-navigation.tsx. Beside the reader the list is a
// resizable UDashboardPanel that the dashboard group remembers; above it, its height is kept here.
import { useElementSize, useLocalStorage, useMediaQuery } from '@vueuse/core'
import type { MessageNavigationEntry, MessageNavigationResponse } from '#handlers/api/messages/navigation/types'
import { useConversationView } from '~/composables/messages/useConversationView'
import {
  provideMessageDetailNavigation,
  provideMessageListState,
  provideMessageListVisibility,
  provideReadingLayoutState,
} from '~/composables/messages/useMessageListContext'
import { useReadingLayout } from '~/composables/messages/useReadingLayout'
import { takeOpenedUnreadMessage } from '~/utils/messages/detail-navigation-utils'
import type { MessageFolderConfig, SelectedMessage } from '~/utils/messages/types'

/** Below this width there is no room for both columns. */
const TWO_COLUMN_MIN_WIDTH = 700
/** The same limits for the list above the reader. */
const SPLIT_MIN_HEIGHT = 480
const LIST_MIN_HEIGHT = 160
const READER_MIN_HEIGHT = 240

const props = defineProps<{ config: MessageFolderConfig }>()
const route = useRoute()
const { t } = useLanguage()
const { query } = useMailSearch()
const { selectedMailbox, isLoading: mailboxesLoading } = useSelectedMailbox()
const [conversationView] = useConversationView()
const [readingLayout] = useReadingLayout()
const isDesktop = useMediaQuery('(min-width: 1024px)')
const container = useTemplateRef<HTMLDivElement>('container')
const { width: containerWidth, height: containerHeight } = useElementSize(container)
const listHeight = useLocalStorage('mailflare-message-list-height', 320)

const selectedMessages = ref<SelectedMessage[]>([])
const offset = ref(0)
const unreadOnly = ref(false)
provideMessageListState({ selectedMessages, offset, unreadOnly })

const selectedMessageId = computed(() => {
  const id = route.params.messageId
  return typeof id === 'string' && id ? id : undefined
})
const grouped = computed(() => conversationView.value && props.config.folder !== 'drafts')
// Before the first measurement the container reads 0, so the preference decides until then.
const twoColumns = computed(() => readingLayout.value === 'columns' && isDesktop.value && (containerWidth.value === 0 || containerWidth.value >= TWO_COLUMN_MIN_WIDTH))
const stacked = computed(() => readingLayout.value === 'split' && isDesktop.value && (containerHeight.value === 0 || containerHeight.value >= SPLIT_MIN_HEIGHT))
/** The list and the reader are both on screen. */
const split = computed(() => twoColumns.value || stacked.value)
const listShown = computed(() => !selectedMessageId.value || split.value)
const showBulkBar = computed(() => selectedMessages.value.length > 0 && split.value)
const renderedListHeight = computed(() => Math.max(LIST_MIN_HEIGHT, Math.min(listHeight.value, (containerHeight.value || 800) - READER_MIN_HEIGHT)))

provideReadingLayoutState({
  // Beside the list the menu ends the reader's header; on its own it ends the open message's header.
  menuInReader: computed(() => twoColumns.value || (!split.value && isDesktop.value && !!selectedMessageId.value)),
  stacked,
})

// The layout outlives the page that renders the list, so a filter change resets the shared list
// here instead of from whichever page happens to be mounted.
watch(() => [query.value, selectedMailbox.value?.id ?? '', props.config.folder, props.config.folderId ?? '', props.config.labelId ?? '', grouped.value, unreadOnly.value].join('\u0000'), () => {
  offset.value = 0
  selectedMessages.value = []
})
watch(() => `${props.config.folder}\u0000${props.config.folderId ?? ''}\u0000${props.config.labelId ?? ''}`, () => {
  unreadOnly.value = false
})

provideMessageListVisibility(computed(() => ({
  visible: split.value,
  singleColumn: !split.value,
  backHref: props.config.hrefPrefix,
  backLabel: props.config.titleKey ? t(props.config.titleKey) : props.config.title,
})))

let resizeStart: { y: number, height: number } | null = null
function startResize(event: PointerEvent) {
  resizeStart = { y: event.clientY, height: renderedListHeight.value }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function resize(event: PointerEvent) {
  if (!resizeStart) return
  const next = resizeStart.height + event.clientY - resizeStart.y
  listHeight.value = Math.round(Math.max(LIST_MIN_HEIGHT, Math.min(next, containerHeight.value - READER_MIN_HEIGHT)))
}
function resizeByKey(event: KeyboardEvent) {
  const step = event.key === 'ArrowUp' ? -16 : event.key === 'ArrowDown' ? 16 : 0
  if (!step) return
  event.preventDefault()
  listHeight.value = Math.max(LIST_MIN_HEIGHT, Math.min(renderedListHeight.value + step, containerHeight.value - READER_MIN_HEIGHT))
}

// Newer/older navigation: a window of ids around the open message, re-anchored when it leaves the window.
const navigationKey = computed(() => `${props.config.folder}:${props.config.folderId ?? ''}:${props.config.labelId ?? ''}:${selectedMailbox.value?.id ?? 'all'}:${grouped.value}`)
const snapshot = shallowRef<{ key: string, entries: MessageNavigationEntry[], hasNewer?: boolean, hasOlder?: boolean }>({ key: '', entries: [] })
const openedUnread = shallowRef<{ key: string, ids: Set<string> }>({ key: '', ids: new Set() })

function recordUnread(messageId: string) {
  const current = openedUnread.value
  const ids = new Set(current.key === navigationKey.value ? current.ids : [])
  if (ids.has(messageId) && current.key === navigationKey.value) return
  ids.add(messageId)
  openedUnread.value = { key: navigationKey.value, ids }
}

const dropped = shallowRef<{ key: string, ids: Set<string> }>({ key: '', ids: new Set() })
function dropEntry(messageId: string) {
  const current = dropped.value
  const ids = new Set(current.key === navigationKey.value ? current.ids : [])
  ids.add(messageId)
  dropped.value = { key: navigationKey.value, ids }
}

onMounted(() => {
  const messageId = takeOpenedUnreadMessage()
  if (messageId) recordUnread(messageId)
})

const requestAnchor = computed(() => {
  const current = snapshot.value
  const id = selectedMessageId.value
  if (!id) return undefined
  const currentIndex = current.key === navigationKey.value ? current.entries.findIndex(entry => entry.id === id) : -1
  const beyondWindow = current.key !== navigationKey.value
    || (current.entries.length > 0 && currentIndex === -1)
    || (currentIndex === 0 && current.hasNewer === true)
    || (currentIndex === current.entries.length - 1 && current.hasOlder === true)
  return beyondWindow ? id : undefined
})

watch(() => [requestAnchor.value, mailboxesLoading.value, navigationKey.value] as const, ([anchor, loading, key], _previous, onCleanup) => {
  if (loading || !anchor) return
  let cancelled = false
  onCleanup(() => {
    cancelled = true
  })
  const params = new URLSearchParams({ folder: props.config.folder })
  if (props.config.folderId) params.set('folderId', props.config.folderId)
  // Previous and next stay inside the open label (upstream 790bcb80).
  if (props.config.labelId) params.set('labelId', props.config.labelId)
  const mailboxId = selectedMailbox.value?.id
  if (mailboxId) params.set('mailboxId', mailboxId)
  if (grouped.value) params.set('group', 'thread')
  params.set('around', anchor)
  void authFetch(`/api/messages/navigation?${params.toString()}`)
    .then((response) => {
      if (!response.ok) throw new Error('Unable to load message navigation')
      return response.json() as Promise<MessageNavigationResponse>
    })
    .then((response) => {
      if (!cancelled) snapshot.value = { key, entries: response.messages, hasNewer: response.hasNewer, hasOlder: response.hasOlder }
    })
    .catch(() => {
      if (!cancelled) snapshot.value = { key, entries: [] }
    })
}, { immediate: true })

provideMessageDetailNavigation({
  entries: computed(() => {
    const current = snapshot.value
    if (current.key !== navigationKey.value) return []
    const unreadIds = openedUnread.value.key === navigationKey.value ? openedUnread.value.ids : null
    const droppedIds = dropped.value.key === navigationKey.value ? dropped.value.ids : null
    return current.entries
      .filter(entry => !droppedIds?.has(entry.id))
      .map(entry => ({ ...entry, unread: entry.unread || !!unreadIds?.has(entry.id) }))
  }),
  hrefPrefix: computed(() => props.config.hrefPrefix),
  recordUnread,
  dropEntry,
})
</script>

<template>
  <!-- One list for the folder and its open messages, so opening or closing a message (or archiving
       it) does not remount the list and flash it empty. Hidden, not unmounted, while the reader
       covers it. The folder's index page renders nothing. -->
  <div ref="container" class="flex min-h-0 min-w-0 flex-1" :class="stacked && 'h-svh flex-col'">
    <!-- A wrapper carries v-show: the panel inside is keyed, and a re-keyed root would lose it. -->
    <div v-show="listShown" class="contents" :aria-hidden="listShown ? undefined : 'true'">
      <MessagesFolderPage
        :config="config"
        :compact="split"
        :stacked="stacked"
        :selected-message-id="selectedMessageId"
        :style="stacked ? { height: `${renderedListHeight}px` } : undefined"
      />
    </div>
    <div
      v-if="stacked"
      role="separator"
      tabindex="0"
      aria-orientation="horizontal"
      :aria-label="t('list.resize')"
      :aria-valuenow="renderedListHeight"
      class="relative z-10 -my-1 h-2 shrink-0 cursor-row-resize outline-none after:absolute after:inset-x-0 after:top-1/2 after:h-px after:bg-default hover:after:bg-primary focus-visible:after:bg-primary"
      @pointerdown="startResize"
      @pointermove="resize"
      @pointerup="resizeStart = null"
      @pointercancel="resizeStart = null"
      @keydown="resizeByKey"
    />
    <!-- A selection replaces the open message; the reader stays mounted underneath. -->
    <MessagesEmptyPane
      v-if="split && (showBulkBar || !selectedMessageId)"
      :folder="config.folder"
      :bulk-folder="config.folderId ? undefined : config.folder"
      :selected-messages="showBulkBar ? selectedMessages : undefined"
      @clear-selection="selectedMessages = []"
    />
    <div v-show="!showBulkBar" class="contents">
      <NuxtPage />
    </div>
  </div>
</template>

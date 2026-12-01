// Folder and mailbox unread counts for the sidebar, the account menu and the app badge. Ported from
// legacy/src/hooks/use-message-counts.ts.
import type { MaybeRefOrGetter } from 'vue'
import { useEventListener } from '@vueuse/core'
import type { MessageCounts, MessageCountsDelta } from '~/types/messages'
import { applyCountsDelta } from '~/utils/messages/counts-delta'
import { clearMessageCountsCache, fetchMessageCounts } from '~/utils/messages/list-cache'
import { registerMessageRefresh } from '~/utils/messages/message-refresh'

const REFRESH_DEBOUNCE_MS = 150

export function emptyMessageCounts(): MessageCounts {
  const zero = () => ({ total: 0, unread: 0 })
  return {
    folders: { inbox: zero(), promotions: zero(), starred: zero(), snoozed: zero(), sent: zero(), scheduled: zero(), drafts: zero(), archived: zero(), spam: zero(), trash: zero() },
    customFolders: {},
    mailboxes: [],
  }
}

/** `mailboxId` null or undefined counts every accessible mailbox. Disabled, it makes no requests. */
export function useMessageCounts(mailboxId: MaybeRefOrGetter<string | null | undefined>, enabled: MaybeRefOrGetter<boolean> = true) {
  const counts = shallowRef<MessageCounts>(emptyMessageCounts())
  const isLoading = ref(toValue(enabled))
  /** True once a load has succeeded, so callers can tell real zeros from the placeholder. */
  const loaded = ref(false)
  let requestNumber = 0
  let refreshTimer: ReturnType<typeof setTimeout> | null = null

  /** `explicit` is the refresh button: no loading state, and a failure is reported to it. */
  async function load(explicit = false) {
    if (!toValue(enabled)) {
      isLoading.value = false
      return
    }
    const current = ++requestNumber
    if (!explicit) isLoading.value = true
    try {
      const next = await fetchMessageCounts(toValue(mailboxId))
      if (current !== requestNumber) return
      // A server from before Promotions answers without its folder.
      counts.value = next ? { ...next, folders: { ...emptyMessageCounts().folders, ...next.folders } } : emptyMessageCounts()
      loaded.value = !!next
    } catch (error) {
      // Counts are decoration; a failed request keeps the last ones.
      if (explicit) throw error
    } finally {
      if (current === requestNumber) isLoading.value = false
    }
  }

  function onMessagesChanged() {
    clearMessageCountsCache()
    if (document.visibilityState !== 'visible') return
    if (refreshTimer) clearTimeout(refreshTimer)
    // The cache was cleared above, so every counter refreshing for the same change shares one request.
    refreshTimer = setTimeout(() => {
      refreshTimer = null
      void load()
    }, REFRESH_DEBOUNCE_MS)
  }

  function onDelta(event: Event) {
    const detail = (event as CustomEvent<MessageCountsDelta>).detail
    if (detail) counts.value = applyCountsDelta(counts.value, detail)
  }

  watch(() => [toValue(mailboxId), toValue(enabled)], () => void load(), { immediate: true })
  if (import.meta.client) {
    useEventListener(window, 'mailflare:messages-changed', onMessagesChanged)
    useEventListener(window, 'mailflare:message-counts-changed', onMessagesChanged)
    useEventListener(window, 'mailflare:message-counts-delta', onDelta)
  }
  const unregisterRefresh = registerMessageRefresh(() => load(true))
  onScopeDispose(() => {
    unregisterRefresh()
    requestNumber += 1
    if (refreshTimer) clearTimeout(refreshTimer)
  })

  return { counts, isLoading, loaded, refresh: () => load() }
}

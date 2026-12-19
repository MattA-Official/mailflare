<script setup lang="ts">
// The unified inbox menu: views over all chosen inboxes on top, then each inbox with its folders. Replaces the
// Email left menu while the plugin is on. Ported from upstream's plugin-email-unified-inbox
// src/components/unified-nav.tsx (the `mail.navigation` slot).
import type { FolderColor } from '#lib/folders/types'
import { useEventListener } from '@vueuse/core'
import { hasActivePromotions } from '#lib/promotions/ui-utils'
import { getMailboxFolders } from '~/utils/folders/client'
import { UNIFIED_VIEWS } from '../../utils/email-unified-inbox/views'

/** Set while "all inboxes" is the choice, so it survives a reload. */
const ALL_KEY = 'mailflare:unified:all'
const CLOSED_KEY = 'mailflare:unified:closed'
const NEVER = '/__never'

type Folder = { id: string, name: string, color?: FolderColor | null }

defineProps<{ collapsed?: boolean }>()
const { t } = useLanguage()
const { selectedMailbox, setSelectedMailbox, mailboxes, isLoading } = useSelectedMailbox()
const { counts } = useMessageCounts(undefined, () => !isLoading.value)
const { shown, sections } = useUnifiedInboxChoice(mailboxes)
const folders = ref<Record<string, Folder[]>>({})
const closed = ref<string[]>([])

function readStored<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return value ? (JSON.parse(value) as T) : fallback
  } catch {
    return fallback
  }
}
function writeStored(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private windows may refuse; the choice then lasts until reload.
  }
}

// After a reload the app picks one inbox; put "all inboxes" back. Later, picking an inbox anywhere ends it.
let restored = false
onMounted(() => {
  closed.value = readStored<string[]>(CLOSED_KEY, [])
})
watch([isLoading, () => selectedMailbox.value?.id ?? null], ([loading, id]) => {
  if (loading) return
  if (!restored) {
    restored = true
    if (readStored(ALL_KEY, false)) setSelectedMailbox(null)
    return
  }
  writeStored(ALL_KEY, !id)
}, { immediate: true })

const shownIds = computed(() => (shown.value ?? []).map(mailbox => mailbox.id).join())
let loadRun = 0
function loadFolders() {
  const run = ++loadRun
  for (const id of shownIds.value ? shownIds.value.split(',') : []) {
    getMailboxFolders<{ folders?: Folder[] }>(id)
      .then((data) => {
        if (run === loadRun) folders.value = { ...folders.value, [id]: data.folders ?? [] }
      })
      .catch(() => {})
  }
}
watch(shownIds, loadFolders, { immediate: true })
if (import.meta.client) useEventListener(window, 'mailflare:folders-changed', loadFolders)

const promotionsOn = computed(() => hasActivePromotions(counts.value.promotionModes))
const views = computed(() => UNIFIED_VIEWS.filter((view) => {
  if (sections.value && !sections.value.includes(view.href)) return false
  if (view.href === '/scheduled') return counts.value.folders.scheduled.total > 0
  if (view.href === '/promotions') return promotionsOn.value
  return true
}))
function viewCount(href: string) {
  const folders = counts.value.folders
  if (href === '/inbox') return folders.inbox.unread
  if (href === '/promotions') return folders.promotions.unread
  if (href === '/drafts') return folders.drafts.total
  if (href === '/scheduled') return folders.scheduled.total
  return undefined
}
const unreadOf = (id: string) => counts.value.mailboxes.find(item => item.mailboxId === id)?.unread

function toggle(id: string) {
  closed.value = closed.value.includes(id) ? closed.value.filter(item => item !== id) : [...closed.value, id]
  writeStored(CLOSED_KEY, closed.value)
}
</script>

<template>
  <nav class="flex flex-col gap-px">
    <NavItem
      v-for="view in views"
      :key="view.href"
      :to="view.href"
      :label="t(view.labelKey)"
      :icon="view.icon"
      :count="viewCount(view.href)"
      :collapsed="collapsed"
      :active-path="!selectedMailbox ? view.href : NEVER"
      @click="setSelectedMailbox(null)"
    />
    <USeparator v-if="views.length > 0" class="my-2" />
    <div v-for="mailbox in shown ?? []" :key="mailbox.id" class="flex flex-col gap-px">
      <UButton
        v-if="!collapsed"
        color="neutral"
        variant="ghost"
        size="xs"
        block
        :aria-expanded="!closed.includes(mailbox.id)"
        :title="`${mailbox.localPart}@${mailbox.hostname}`"
        :icon="closed.includes(mailbox.id) ? 'i-lucide-chevron-right' : 'i-lucide-chevron-down'"
        class="justify-start text-muted"
        @click="toggle(mailbox.id)"
      >
        <span class="min-w-0 flex-1 truncate text-left">{{ mailbox.displayName ?? mailbox.localPart }}</span>
        <span v-if="closed.includes(mailbox.id) && unreadOf(mailbox.id)" class="tabular-nums">{{ unreadOf(mailbox.id)! > 99 ? '99+' : unreadOf(mailbox.id) }}</span>
      </UButton>
      <template v-if="collapsed || !closed.includes(mailbox.id)">
        <NavItem
          to="/inbox"
          :label="collapsed ? (mailbox.displayName ?? mailbox.localPart) : t('navigation.inbox')"
          icon="i-lucide-inbox"
          :count="unreadOf(mailbox.id)"
          :collapsed="collapsed"
          :active-path="selectedMailbox?.id === mailbox.id ? '/inbox' : NEVER"
          @click="setSelectedMailbox(mailbox)"
        />
        <template v-if="!collapsed">
          <NavItem
            v-for="folder in folders[mailbox.id] ?? []"
            :key="folder.id"
            :to="`/labels/${folder.id}`"
            :label="folder.name"
            icon="i-lucide-tag"
            :icon-color="folder.color ?? undefined"
            :count="counts.customFolders[folder.id]?.unread"
            @click="setSelectedMailbox(mailbox)"
          />
        </template>
      </template>
    </div>
  </nav>
</template>

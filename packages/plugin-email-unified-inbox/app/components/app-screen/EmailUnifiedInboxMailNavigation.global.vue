<script setup lang="ts">
// The unified inbox menu: views over all chosen inboxes on top, then each inbox with its folders. Replaces the
// Email left menu while the plugin is on. Ported from upstream's plugin-email-unified-inbox
// src/components/unified-nav.tsx (the `mail.navigation` slot).
//
// Fork changes (docs/PORTING.md, "Unified inbox menu plugin"): the combined views are where the app opens, not
// the primary inbox; each inbox's name opens its inbox, its labels follow as upstream's do, and its chevron shows its
// other folders (Sent, Drafts, Archived, Spam, Trash), which upstream's menu has no way to reach; and rows take
// dropped messages as the classic menu's do.
import type { FolderColor } from '#lib/folders/types'
import { DEFAULT_FOLDER_COLOR } from '#lib/folders/colors'
import type { TranslationKey } from '#lib/i18n/types'
import type { MailboxOption } from '~/composables/useSelectedMailbox'
import { useEventListener } from '@vueuse/core'
import { hasActivePromotions } from '#lib/promotions/ui-utils'
import { getMailboxFolders } from '~/utils/folders/client'
import { moveMessagesFromNav } from '~/utils/messages/list-cache'
import { UNIFIED_VIEWS } from '../../utils/email-unified-inbox/views'
import { useUnifiedInboxStrings } from '../../utils/email-unified-inbox/strings'

/** Set while "all inboxes" is the choice, so it survives a reload. Unset (first visit): all inboxes. */
const ALL_KEY = 'mailflare:unified:all'
/** The inboxes whose folders are showing. */
const OPEN_KEY = 'mailflare:unified:open'
const NEVER = '/__never'

type Folder = { id: string, name: string, color?: FolderColor | null }
type DropAction = 'archive' | 'spam' | 'trash'

/** One inbox's own folders, under its name. */
const INBOX_FOLDERS: { href: string, labelKey: TranslationKey, icon: string, drop?: DropAction }[] = [
  { href: '/sent', labelKey: 'navigation.sent', icon: 'i-lucide-send' },
  { href: '/drafts', labelKey: 'navigation.drafts', icon: 'i-lucide-file-text' },
  { href: '/archived', labelKey: 'navigation.archived', icon: 'i-lucide-archive', drop: 'archive' },
  { href: '/spam', labelKey: 'navigation.spam', icon: 'i-lucide-shield-alert', drop: 'spam' },
  { href: '/trash', labelKey: 'navigation.trash', icon: 'i-lucide-trash-2', drop: 'trash' },
]
const DROPS: Record<string, DropAction> = { '/archived': 'archive', '/spam': 'spam', '/trash': 'trash' }

defineProps<{ collapsed?: boolean }>()
const { t } = useLanguage()
const s = useUnifiedInboxStrings()
const route = useRoute()
const { selectedMailbox, setSelectedMailbox, mailboxes, isLoading } = useSelectedMailbox()
const { counts } = useMessageCounts(undefined, () => !isLoading.value)
const { shown, sections } = useUnifiedInboxChoice(mailboxes)
const folders = ref<Record<string, Folder[]>>({})
const opened = ref<string[]>([])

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

// The app always picks one inbox when it loads (and Settings picks the primary one); put "all inboxes" back unless
// the person last chose a single inbox here. After that, picking an inbox anywhere ends it.
let restored = false
onMounted(() => {
  opened.value = readStored<string[]>(OPEN_KEY, [])
})
watch([isLoading, () => selectedMailbox.value?.id ?? null], ([loading, id]) => {
  if (loading) return
  if (!restored) {
    restored = true
    if (readStored(ALL_KEY, true)) setSelectedMailbox(null)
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
const nameOf = (mailbox: MailboxOption) => mailbox.displayName ?? mailbox.localPart
const isAt = (href: string) => route.path === href || route.path.startsWith(`${href}/`)
const isCurrent = (id: string) => selectedMailbox.value?.id === id

function dropOn(action: DropAction | undefined) {
  return action ? (messageIds: string[]) => void moveMessagesFromNav({ messageIds, action }).catch(() => {}) : undefined
}

// An inbox's folders show while opened, and while one of them is the page shown. Its labels always show.
function isOpen(mailbox: MailboxOption) {
  if (opened.value.includes(mailbox.id)) return true
  return isCurrent(mailbox.id) && INBOX_FOLDERS.some(folder => isAt(folder.href))
}
// Upstream 06ffa4a: a label's name and colour are edited from the menu. The dialog tells the menu to reload.
const editing = shallowRef<{ mailboxId: string, folder: { id: string, name: string, color: FolderColor } } | null>(null)
const editOpen = ref(false)
function editFolder(mailboxId: string, folder: Folder) {
  editing.value = { mailboxId, folder: { id: folder.id, name: folder.name, color: folder.color ?? DEFAULT_FOLDER_COLOR } }
  editOpen.value = true
}

function toggle(mailbox: MailboxOption) {
  const open = isOpen(mailbox)
  opened.value = open ? opened.value.filter(item => item !== mailbox.id) : [...opened.value, mailbox.id]
  writeStored(OPEN_KEY, opened.value)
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
      :on-message-drop="dropOn(DROPS[view.href])"
      @click="setSelectedMailbox(null)"
    />
    <USeparator v-if="views.length > 0" class="my-2" />
    <div v-for="mailbox in shown ?? []" :key="mailbox.id" class="flex flex-col gap-px">
      <div class="flex min-w-0 items-center gap-0.5">
        <UButton
          v-if="!collapsed"
          color="neutral"
          variant="ghost"
          size="xs"
          square
          :icon="isOpen(mailbox) ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
          :aria-expanded="isOpen(mailbox)"
          :aria-label="`${isOpen(mailbox) ? s('nav.hideFolders') : s('nav.showFolders')}: ${nameOf(mailbox)}`"
          class="shrink-0 text-muted"
          @click="toggle(mailbox)"
        />
        <div class="min-w-0 flex-1" :title="`${mailbox.localPart}@${mailbox.hostname}`">
          <NavItem
            to="/inbox"
            :label="nameOf(mailbox)"
            icon="i-lucide-inbox"
            :count="unreadOf(mailbox.id)"
            :collapsed="collapsed"
            :active-path="isCurrent(mailbox.id) ? '/inbox' : NEVER"
            @click="setSelectedMailbox(mailbox)"
          />
        </div>
      </div>
      <div v-if="!collapsed" class="flex flex-col gap-px ps-6">
        <template v-if="isOpen(mailbox)">
          <NavItem
            v-for="folder in INBOX_FOLDERS"
            :key="folder.href"
            :to="folder.href"
            :label="t(folder.labelKey)"
            :icon="folder.icon"
            :active-path="isCurrent(mailbox.id) ? folder.href : NEVER"
            :on-message-drop="dropOn(folder.drop)"
            @click="setSelectedMailbox(mailbox)"
          />
        </template>
        <NavItem
          v-for="folder in folders[mailbox.id] ?? []"
          :key="folder.id"
          :to="`/labels/${folder.id}`"
          :label="folder.name"
          icon="i-lucide-tag"
          :icon-color="folder.color ?? undefined"
          :count="counts.customFolders[folder.id]?.unread"
          :on-edit="() => editFolder(mailbox.id, folder)"
          :edit-label="t('navigation.editFolder')"
          @click="setSelectedMailbox(mailbox)"
        />
      </div>
    </div>
    <NavCreateFolderModal v-if="editing" v-model:open="editOpen" :mailbox-id="editing.mailboxId" :folder="editing.folder" />
  </nav>
</template>

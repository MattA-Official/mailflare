<script setup lang="ts">
// Settings -> Inbox -> Subscriptions -> All subscriptions: promotional senders of the last 90 days, with
// each sender's Inbox/Promotions rule, unsubscribe, block and "move all to Trash". `mailboxId` narrows the
// list to one mailbox; without it every mailbox with Promotions on is listed. Ported from upstream's
// app-email src/pages/(settings)/components/subscriptions-page.tsx and subscription-parts.tsx.
import type { DropdownMenuItem, TableColumn } from '@nuxt/ui'
import { dispatchMessagesChanged } from '#lib/messages/change-events'
import type { CopyDescriptor } from '#lib/promotions/move-utils'
import type { SubscriptionCategory, SubscriptionRowAction, SubscriptionRowData, SubscriptionRowView } from '#lib/promotions/subscriptions-ui-types'
import {
  categoryResultCopy,
  categoryToApi,
  daysSince,
  formatReadRate,
  getPager,
  getRowView,
  mailboxesWithPromotions,
  pageBackOffset,
  SUBSCRIPTIONS_PAGE_SIZE,
  trashConfirmCopy,
  trashResultCopy,
} from '#lib/promotions/subscriptions-ui-utils'
import type { TranslationKey } from '#lib/i18n/types'
import { formatUserDate } from '#lib/time/utils'
import { getMailboxAddress } from '~/composables/useSelectedMailbox'
import { confirmDestructive, confirmDialog } from '~/utils/confirm-dialog'
import { blockMessageContact, openUnsubscribeUrl } from '~/utils/messages/message-actions-utils'
import { requestUnsubscribe } from '~/utils/messages/unsubscribe-utils'
import { fetchSubscriptions, previewSenderTrash, saveSenderCategory, trashSender } from '~/utils/promotions/subscriptions-client'

const props = defineProps<{ mailboxId?: string }>()
const emit = defineEmits<{ chooseMailbox: [mailboxId: string | undefined] }>()

/** A sender of one mailbox; the list can mix several mailboxes. */
type Row = SubscriptionRowData & { mailboxId: string }
type Item = { row: Row, view: SubscriptionRowView, mailboxLabel?: string, key: string }

const CATEGORY_LABELS: Record<SubscriptionCategory, TranslationKey> = {
  auto: 'subscriptions.category.auto',
  inbox: 'subscriptions.category.inbox',
  promotions: 'subscriptions.category.promotions',
}
const ACTION_LABELS: Record<SubscriptionRowAction, TranslationKey> = {
  unsubscribe: 'actions.unsubscribe',
  unsubscribeTrash: 'subscriptions.action.unsubscribeTrash',
  block: 'subscriptions.action.block',
  trash: 'subscriptions.action.trash',
}
const ACTION_ICONS: Record<SubscriptionRowAction, string> = { unsubscribe: 'i-lucide-bell-off', unsubscribeTrash: 'i-lucide-bell-off', block: 'i-lucide-ban', trash: 'i-lucide-trash-2' }
const DATE_FORMAT: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' }

const { t, locale } = useLanguage()
const toast = useToast()
const { mailboxes, isLoading: mailboxesLoading } = useSelectedMailbox()
const text = (items: CopyDescriptor[]) => items.map(item => t(item.key as TranslationKey, item.vars)).join(' ')

// Each mailbox's own Promotions setting, the answer the Promotions settings show. The all-inbox counts are not used:
// they may be narrowed to the mailboxes of a unified view, which would hide a mailbox that has Promotions on.
const modes = ref<Record<string, string> | null>(null)
const allIds = computed(() => mailboxes.value.map(mailbox => mailbox.id).join(','))
watch([allIds, mailboxesLoading], async ([ids, loading]) => {
  if (loading) return
  const entries = await Promise.all((ids ? ids.split(',') : []).map(async (id) => {
    try {
      const response = await authFetch(`/api/mailboxes/${id}/promotions`)
      const data = await response.json().catch(() => ({})) as { mode?: string }
      return [id, response.ok && data.mode ? data.mode : 'off'] as const
    }
    catch {
      return [id, 'off'] as const
    }
  }))
  if (ids === allIds.value) modes.value = Object.fromEntries(entries)
}, { immediate: true })

const choices = computed(() => mailboxesWithPromotions(mailboxes.value, modes.value ?? undefined))
const targetIds = computed(() => {
  const ids = choices.value.map(mailbox => mailbox.id)
  return props.mailboxId && ids.includes(props.mailboxId) ? [props.mailboxId] : ids
})
const targetKey = computed(() => targetIds.value.join(','))
const showMailbox = computed(() => choices.value.length > 1 && targetIds.value.length > 1)
const mailboxItems = computed(() => [
  { value: '', label: t('subscriptions.allMailboxes') },
  ...choices.value.map(mailbox => ({ value: mailbox.id, label: getMailboxAddress(mailbox) ?? mailbox.id })),
])
const categoryItems = computed(() => (Object.keys(CATEGORY_LABELS) as SubscriptionCategory[]).map(value => ({ value, label: t(CATEGORY_LABELS[value]) })))

const offset = ref(0)
const status = ref<'loading' | 'ready' | 'error'>('loading')
const senders = ref<Row[]>([])
const total = ref(0)
const error = ref<string | null>(null)
const busy = ref(false)
let request = 0

async function load(quiet = false) {
  const ids = targetIds.value
  if (!ids.length) return
  const current = ++request
  const at = offset.value
  if (!quiet) status.value = 'loading'
  try {
    // One mailbox pages on the server. Several are merged here: each gives its first `at + page` senders.
    const pages = await Promise.all(ids.map(id => fetchSubscriptions(ids.length === 1 ? { mailboxId: id, offset: at, limit: SUBSCRIPTIONS_PAGE_SIZE } : { mailboxId: id, offset: 0, limit: at + SUBSCRIPTIONS_PAGE_SIZE })))
    if (current !== request) return
    const sum = pages.reduce((count, page) => count + page.total, 0)
    const merged: Row[] = pages.flatMap((page, index) => page.senders.map(sender => ({ ...sender, mailboxId: ids[index]! })))
    const rows = ids.length === 1 ? merged : merged.sort((a, b) => b.total - a.total || b.lastReceived.localeCompare(a.lastReceived)).slice(at, at + SUBSCRIPTIONS_PAGE_SIZE)
    // The last sender of a page was trashed or moved: show the page before it.
    const back = pageBackOffset({ offset: at, pageSize: SUBSCRIPTIONS_PAGE_SIZE, returned: rows.length, total: sum })
    if (back !== at) {
      offset.value = back
      return
    }
    senders.value = rows
    total.value = sum
    status.value = 'ready'
  }
  catch {
    if (current === request) status.value = 'error'
  }
}

watch(targetKey, () => {
  offset.value = 0
  error.value = null
})
watch([targetKey, offset], () => void load(), { immediate: true })

function refresh() {
  dispatchMessagesChanged()
  return load(true)
}

const permissionOf = (id: string) => choices.value.find(item => item.id === id)?.permission
const addressOf = (id: string) => {
  const item = choices.value.find(candidate => candidate.id === id)
  return item ? getMailboxAddress(item) ?? id : id
}
const items = computed<Item[]>(() => senders.value.map(row => ({
  row,
  view: getRowView(row, permissionOf(row.mailboxId)),
  mailboxLabel: showMailbox.value ? addressOf(row.mailboxId) : undefined,
  key: `${row.mailboxId}:${row.senderAddress}`,
})))
const pager = computed(() => getPager({ offset: offset.value, count: senders.value.length, total: total.value, pageSize: SUBSCRIPTIONS_PAGE_SIZE }))

const say = (...copy: CopyDescriptor[]) => toast.add({ title: text(copy), color: 'success' })

/** One request at a time. `work` reports its own outcome; whatever it throws shows as `failure`. */
async function guarded(failure: CopyDescriptor, work: (begin: () => void) => Promise<void>) {
  if (busy.value) return
  error.value = null
  try {
    await work(() => {
      busy.value = true
    })
  }
  catch {
    error.value = text([failure])
  }
  finally {
    busy.value = false
  }
}

function changeCategory(row: Row, category: SubscriptionCategory) {
  void guarded({ key: 'subscriptions.categoryFailed' }, async (begin) => {
    begin()
    const result = await saveSenderCategory({ mailboxId: row.mailboxId, senderAddress: row.senderAddress, category: categoryToApi(category) })
    say(categoryResultCopy(category, result))
    await refresh()
  })
}

/** The reader's flow: the route picks one-click, mailto or link; this only reports which. Throws when it fails. */
async function unsubscribe(row: SubscriptionRowData): Promise<CopyDescriptor> {
  const result = await requestUnsubscribe(row.latestMessageId!)
  if (result.method === 'link') {
    openUnsubscribeUrl(result.url)
    return { key: 'actions.unsubscribeLinkOpened' }
  }
  return { key: result.method === 'mailto' ? 'actions.unsubscribeEmailSent' : 'actions.unsubscribed' }
}

const confirmUnsubscribe = () => confirmDialog({ title: t('actions.unsubscribeConfirmTitle'), message: t('actions.unsubscribeConfirmDescription'), confirmLabel: t('actions.unsubscribe') })

function runAction(row: Row, action: SubscriptionRowAction) {
  const target = { mailboxId: row.mailboxId, senderAddress: row.senderAddress }
  const failure: Record<SubscriptionRowAction, CopyDescriptor> = {
    unsubscribe: { key: 'actions.unsubscribeFailed' },
    unsubscribeTrash: { key: 'actions.unsubscribeFailed' },
    block: { key: 'subscriptions.blockFailed' },
    trash: { key: 'subscriptions.trashFailed' },
  }
  void guarded(failure[action], async (begin) => {
    if (action === 'unsubscribe') {
      if (!await confirmUnsubscribe()) return
      begin()
      say(await unsubscribe(row))
    }
    else if (action === 'block') {
      if (!await confirmDestructive({ title: t('subscriptions.blockConfirmTitle'), message: t('subscriptions.blockConfirm', { sender: row.senderAddress }), confirmLabel: t('subscriptions.action.block') })) return
      begin()
      await blockMessageContact(target)
      say({ key: 'subscriptions.blockDone', vars: { sender: row.senderAddress } })
    }
    else {
      const copy = trashConfirmCopy(action, await previewSenderTrash(target))
      if (!copy) {
        // Nothing of the last 90 days to move: an unsubscribe-and-trash is just the unsubscribe.
        if (action === 'trash') return void say({ key: 'subscriptions.trashNothing' })
        if (!await confirmUnsubscribe()) return
        begin()
        say(await unsubscribe(row))
        return void await refresh()
      }
      const title = t(action === 'trash' ? 'subscriptions.trashConfirmTitle' : 'subscriptions.unsubscribeTrashConfirmTitle')
      if (!await confirmDestructive({ title, message: text(copy), confirmLabel: t(ACTION_LABELS[action]) })) return
      begin()
      const done: CopyDescriptor[] = []
      // Unsubscribe first: if the sender offers no way out, nothing is trashed.
      if (action === 'unsubscribeTrash') done.push(await unsubscribe(row))
      try {
        done.push(...trashResultCopy(await trashSender(target)))
      }
      catch {
        if (done.length) say(...done)
        error.value = text([failure.trash])
        return void await refresh()
      }
      say(...done)
    }
    await refresh()
  })
}

function actionItems(item: Item): DropdownMenuItem[] {
  return item.view.actions.map(action => ({
    label: t(ACTION_LABELS[action]),
    icon: ACTION_ICONS[action],
    color: action === 'trash' || action === 'block' ? 'error' as const : undefined,
    disabled: busy.value,
    onSelect: () => runAction(item.row, action),
  }))
}

const lastReceived = (value: string) => new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' }).format(-daysSince(value, new Date()), 'day')

const columns = computed<TableColumn<Item>[]>(() => [
  { id: 'sender', header: t('subscriptions.col.sender'), meta: { class: { th: 'w-[34%]' } } },
  { id: 'messages', header: t('subscriptions.col.messages'), cell: ({ row }) => t('subscriptions.messages', { count: row.original.row.total }) },
  { id: 'lastReceived', header: t('subscriptions.col.lastReceived') },
  { id: 'readRate', header: t('subscriptions.col.readRate'), cell: ({ row }) => formatReadRate(row.original.row.readRate), meta: { class: { th: 'w-24' } } },
  { id: 'category', header: t('subscriptions.col.category'), meta: { class: { th: 'w-48' } } },
  { id: 'actions', header: () => h('span', { class: 'sr-only' }, t('subscriptions.col.actions')), meta: { class: { th: 'w-14', td: 'text-end' } } },
])
</script>

<template>
  <div>
    <div v-if="mailboxesLoading || !modes" class="space-y-2" aria-hidden="true">
      <USkeleton v-for="index in 4" :key="index" class="h-12 rounded-lg" />
    </div>
    <UEmpty v-else-if="choices.length === 0" icon="i-lucide-tag" :title="t('subscriptions.empty')" :description="t('subscriptions.noInboxEnabled')" />
    <template v-else>
      <USelect
        v-if="choices.length > 1"
        :model-value="targetIds.length === 1 ? targetIds[0] : ''"
        :items="mailboxItems"
        :aria-label="t('subscriptions.mailbox')"
        class="mb-4 sm:w-72"
        @update:model-value="value => emit('chooseMailbox', value || undefined)"
      />
      <UAlert v-if="error" color="error" variant="subtle" role="alert" :title="error" class="mb-4" />
      <div v-if="status === 'loading'" class="space-y-2" role="status" aria-busy="true">
        <span class="sr-only">{{ t('common.loading') }}</span>
        <USkeleton v-for="index in 4" :key="index" class="h-12 rounded-lg" />
      </div>
      <UAlert
        v-else-if="status === 'error'"
        color="error"
        variant="subtle"
        role="alert"
        :title="t('subscriptions.loadFailed')"
        :actions="[{ label: t('subscriptions.retry'), color: 'neutral', variant: 'outline', onClick: () => void load() }]"
      />
      <UEmpty v-else-if="items.length === 0" icon="i-lucide-tag" :title="t('subscriptions.empty')" />
      <div v-else :aria-busy="busy">
        <UTable :data="items" :columns="columns" :caption="t('navigation.subscriptions')" class="max-md:hidden" :ui="{ base: 'table-fixed', td: 'align-middle text-default' }">
          <template #sender-cell="{ row }">
            <SettingsMailSubscriptionSender :row="row.original.row" :view="row.original.view" :mailbox-label="row.original.mailboxLabel" />
          </template>
          <template #lastReceived-cell="{ row }">
            <time :datetime="row.original.row.lastReceived" :title="formatUserDate(row.original.row.lastReceived, { ...DATE_FORMAT, hour: 'numeric', minute: '2-digit' })">{{ lastReceived(row.original.row.lastReceived) }}</time>
          </template>
          <template #category-cell="{ row }">
            <USelect
              v-if="row.original.view.canChange"
              :model-value="row.original.view.category"
              :items="categoryItems"
              :disabled="busy"
              :aria-label="t('subscriptions.categoryLabel', { sender: row.original.row.senderAddress })"
              size="sm"
              @update:model-value="value => changeCategory(row.original.row, value as SubscriptionCategory)"
            />
            <span v-else class="text-sm">{{ t(CATEGORY_LABELS[row.original.view.category]) }}</span>
          </template>
          <template #actions-cell="{ row }">
            <UDropdownMenu v-if="row.original.view.actions.length" :items="actionItems(row.original)" :content="{ align: 'end' }">
              <UButton icon="i-lucide-ellipsis-vertical" color="neutral" variant="ghost" size="sm" :disabled="busy" :aria-label="t('subscriptions.actionsFor', { sender: row.original.row.senderAddress })" />
            </UDropdownMenu>
          </template>
        </UTable>
        <ul class="divide-y divide-default md:hidden">
          <li v-for="item in items" :key="item.key" class="space-y-3 py-4">
            <div class="flex items-start justify-between gap-2">
              <SettingsMailSubscriptionSender :row="item.row" :view="item.view" :mailbox-label="item.mailboxLabel" />
              <UDropdownMenu v-if="item.view.actions.length" :items="actionItems(item)" :content="{ align: 'end' }">
                <UButton icon="i-lucide-ellipsis-vertical" color="neutral" variant="ghost" :disabled="busy" :aria-label="t('subscriptions.actionsFor', { sender: item.row.senderAddress })" />
              </UDropdownMenu>
            </div>
            <dl class="grid grid-cols-3 gap-2 text-sm">
              <div class="min-w-0">
                <dt class="text-xs text-muted">{{ t('subscriptions.col.messages') }}</dt>
                <dd>{{ t('subscriptions.messages', { count: item.row.total }) }}</dd>
              </div>
              <div class="min-w-0">
                <dt class="text-xs text-muted">{{ t('subscriptions.col.lastReceived') }}</dt>
                <dd><time :datetime="item.row.lastReceived">{{ lastReceived(item.row.lastReceived) }}</time></dd>
              </div>
              <div class="min-w-0">
                <dt class="text-xs text-muted">{{ t('subscriptions.col.readRate') }}</dt>
                <dd>{{ formatReadRate(item.row.readRate) }}</dd>
              </div>
            </dl>
            <div class="flex items-center gap-2 text-sm">
              <span class="text-muted">{{ t('subscriptions.col.category') }}</span>
              <USelect
                v-if="item.view.canChange"
                :model-value="item.view.category"
                :items="categoryItems"
                :disabled="busy"
                :aria-label="t('subscriptions.categoryLabel', { sender: item.row.senderAddress })"
                class="flex-1"
                @update:model-value="value => changeCategory(item.row, value as SubscriptionCategory)"
              />
              <span v-else>{{ t(CATEGORY_LABELS[item.view.category]) }}</span>
            </div>
          </li>
        </ul>
        <p v-if="!items.some(item => item.view.canChange)" class="mt-4 text-sm text-muted">{{ t('settings.promotions.readOnlyNote') }}</p>
        <nav :aria-label="t('subscriptions.pager.label')" class="mt-4 flex items-center justify-between gap-3">
          <span class="text-sm text-muted">{{ t('subscriptions.pager.range', { start: pager.start, end: pager.end, total: pager.total }) }}</span>
          <span class="flex gap-2">
            <UButton icon="i-lucide-chevron-left" color="neutral" variant="outline" size="sm" class="rtl:rotate-180" :disabled="pager.prevOffset === null || busy" :aria-label="t('list.previousPage')" @click="offset = pager.prevOffset ?? 0" />
            <UButton icon="i-lucide-chevron-right" color="neutral" variant="outline" size="sm" class="rtl:rotate-180" :disabled="pager.nextOffset === null || busy" :aria-label="t('list.nextPage')" @click="offset = pager.nextOffset ?? 0" />
          </span>
        </nav>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
// Settings -> Inbox -> Rules: every rule in one table, domain rules (block, then catch-all and forwarding) and the
// selected inbox's rules, for one domain at a time, with a column that says when each runs. Ported from upstream's
// app-email src/pages/(settings)/components/rules-table.tsx. The rows and dialogs come from AdminEmailDomainRouting
// and SettingsMailInboxRules in their `embedded` mode.
import type { DropdownMenuItem, TableColumn } from '@nuxt/ui'
import type { RuleRow } from '~/types/settings/rules'
import { canManageDomains } from '#lib/auth/admin'
import { fetchAdminRoutingDomains } from '~/utils/admin/email/routing'

type Exposed = { rows: RuleRow[], loading: boolean }
type DomainExposed = Exposed & { canManage: boolean, openCreate: () => void }
type InboxExposed = Exposed & { mailboxId: string, openCreate: () => void }

const { t } = useLanguage()
const openSettings = useOpenSettings()
const user = useCurrentUser()
const { selectedMailbox, mailboxes } = useSelectedMailbox()
const managesDomains = computed(() => !!user.value && canManageDomains(user.value))

// Someone who manages domains may pick any of them; everyone else picks among the domains of their inboxes.
const { data: managed } = useAsyncData('admin-routing-domains', () => managesDomains.value ? fetchAdminRoutingDomains() : Promise.resolve([]), { watch: [managesDomains], default: () => [] })
const domains = computed(() => [...new Map([
  ...mailboxes.value.map(mailbox => ({ id: mailbox.domainId, hostname: mailbox.hostname })),
  ...managed.value.map(domain => ({ id: domain.id, hostname: domain.hostname })),
].map(item => [item.id, item])).values()])
const pickedDomainId = ref('')
const selectedDomain = computed(() => domains.value.find(item => item.id === (pickedDomainId.value || selectedMailbox.value?.domainId)) ?? domains.value[0])
const domainItems = computed(() => domains.value.map(item => ({ value: item.id, label: item.hostname })))

const domainRules = ref<DomainExposed | null>(null)
const inboxRules = ref<InboxExposed | null>(null)
const inboxAddress = computed(() => (selectedMailbox.value ? `${selectedMailbox.value.localPart}@${selectedMailbox.value.hostname}` : ''))
// Inbox rules belong to the selected inbox, so they show only under its domain.
const showInbox = computed(() => !!selectedDomain.value && selectedMailbox.value?.domainId === selectedDomain.value.id)
const loading = computed(() => !!domainRules.value?.loading || !!inboxRules.value?.loading)
const rows = computed<RuleRow[]>(() => [...(domainRules.value?.rows ?? []), ...(showInbox.value ? inboxRules.value?.rows ?? [] : [])])

const addItems = computed<DropdownMenuItem[]>(() => [
  ...(domainRules.value?.canManage ? [{ label: t('rules.addDomainRule', { host: selectedDomain.value?.hostname ?? '' }), icon: 'i-lucide-globe', disabled: !selectedDomain.value, onSelect: () => domainRules.value?.openCreate() }] : []),
  { label: t('rules.addInboxRule', { address: inboxAddress.value }), icon: 'i-lucide-inbox', disabled: !showInbox.value || !inboxRules.value?.mailboxId, onSelect: () => inboxRules.value?.openCreate() },
])

const columns = computed<TableColumn<RuleRow>[]>(() => [
  { id: 'icon', header: () => h('span', { class: 'sr-only' }, t('rules.column.action')), meta: { class: { th: 'w-px', td: 'w-px' } } },
  { id: 'rule', header: t('rules.column.rule'), meta: { class: { td: 'whitespace-normal' } } },
  { id: 'when', header: t('rules.column.when'), cell: ({ row }) => row.original.when, meta: { class: { td: 'text-muted whitespace-nowrap' } } },
  { id: 'actions', header: () => h('span', { class: 'sr-only' }, t('common.actions')), meta: { class: { td: 'w-px whitespace-nowrap text-right' } } },
])
</script>

<template>
  <SettingsMailSettingsPage id="settings-rules" :title="t('settings.nav.rules')" :crumbs="[{ label: t('settings.nav.inbox'), onClick: () => openSettings('inbox') }, { label: t('settings.nav.rules') }]">
    <template #actions>
      <USelect v-if="selectedDomain && domains.length > 1" v-model="pickedDomainId" :items="domainItems" :placeholder="selectedDomain.hostname" :aria-label="t('routingAdmin.domain')" class="w-auto" />
      <UDropdownMenu :items="addItems" :content="{ align: 'end' }">
        <UButton icon="i-lucide-plus" :label="t('rules.add')" :disabled="!selectedDomain && !showInbox" />
      </UDropdownMenu>
    </template>
    <USkeleton v-if="loading" class="h-14 w-full rounded-xl" />
    <UTable v-else :data="rows" :columns="columns" :empty="t('rules.none')" :caption="t('settings.nav.rules')" :ui="{ tr: 'group', td: 'text-default' }">
      <template #icon-cell="{ row }">
        <UTooltip :text="`${row.original.name} · ${row.original.action}`">
          <UIcon :name="row.original.icon" class="size-4 text-muted" role="img" tabindex="0" :aria-label="`${row.original.name} · ${row.original.action}`" />
        </UTooltip>
      </template>
      <template #rule-cell="{ row }">
        <span class="flex flex-wrap items-center gap-2 font-medium break-words text-highlighted">
          {{ row.original.name }}
          <UBadge v-if="row.original.disabled" color="neutral" variant="soft" :label="t('routing.disabled')" />
        </span>
        <span v-if="row.original.detail" class="block text-xs text-muted">{{ row.original.detail }}</span>
      </template>
      <template #actions-cell="{ row }">
        <span class="inline-flex items-center gap-3">
          <!-- Hidden until the row is hovered or focused; always shown on touch screens. -->
          <span class="inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100">
            <UTooltip :text="t('rules.update')">
              <UButton icon="i-lucide-pencil" color="neutral" variant="ghost" size="sm" :aria-label="`${t('rules.update')}: ${row.original.name}`" @click="row.original.onEdit" />
            </UTooltip>
            <UTooltip :text="t('rules.delete')">
              <UButton icon="i-lucide-trash-2" color="neutral" variant="ghost" size="sm" :aria-label="`${t('rules.delete')}: ${row.original.name}`" @click="row.original.onDelete" />
            </UTooltip>
          </span>
          <!-- Inbox rules have no switch; the space keeps the buttons in line. -->
          <USwitch v-if="row.original.onToggle" size="sm" :model-value="!!row.original.enabled" :aria-label="`${t('routing.enableRule')}: ${row.original.name}`" @update:model-value="row.original.onToggle" />
          <span v-else aria-hidden="true" class="w-8" />
        </span>
      </template>
    </UTable>
    <AdminEmailDomainRouting v-if="selectedDomain" :key="selectedDomain.id" ref="domainRules" :domain="selectedDomain" embedded />
    <SettingsMailInboxRules ref="inboxRules" embedded />
  </SettingsMailSettingsPage>
</template>

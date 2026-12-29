<script setup lang="ts">
// The mailbox list, which gives way to the "Create mailbox" form while it is open. Ported from upstream
// app-email src/pages/(admin)/mailboxes/page.tsx. Mounted by /mailboxes (admin) and /settings/mailboxes;
// inside the settings modal its links stay in the modal, and the page swaps its title and button while the form is open.
import type { MailboxDomain, MailboxOwner, MailboxesResponse, MailboxStatus } from '~/types/admin/email/mailboxes'
import { errorMessage } from '~/utils/admin/email/domains'
import { formatAccountDateTime, formatAccountDay, getMailboxAddress, getMailboxName, notifyMailboxesChanged } from '~/utils/admin/email/mailboxes'

const { t } = useLanguage()
const inModal = useSettingsModal() !== null
const settingsLink = useSettingsLink()
const mailboxLink = (id: string) => (inModal ? settingsLink(`mailboxes/${id}`) : `/mailboxes/${id}`)
const user = useCurrentUser()

const { data: domains } = useAsyncData('mailbox-domains', () => api<{ domains: MailboxDomain[] }>('/api/domains'))
const { data: mailboxes, status, refresh } = useAsyncData('admin-mailboxes', () => api<MailboxesResponse>('/api/mailboxes'))

// The page puts the New mailbox button in its header and opens the form through this model.
const createOpen = defineModel<boolean>('createOpen', { default: false })
const displayName = ref('')
const localPart = ref('')
const domainId = ref<string | undefined>()
const ownerUserId = ref<string | undefined>()
const mailboxType = ref<'personal' | 'shared'>('personal')
const accounts = ref<MailboxOwner[]>([])
const pending = ref(false)
const createError = ref<string | null>(null)

watch(createOpen, async (open) => {
  if (!open) return
  // The domain list puts the primary domain first, so it is the preselected one.
  domainId.value ||= domains.value?.domains[0]?.id
  displayName.value ||= user.value?.name?.trim() || ''
  ownerUserId.value ||= user.value?.id
  accounts.value = await api<{ accounts: MailboxOwner[] }>('/api/accounts').then(r => r.accounts ?? []).catch(() => [])
})

const mailboxOwners = computed(() => {
  const owners = [...accounts.value]
  const me = user.value
  if (me?.id && !owners.some(owner => owner.id === me.id)) {
    owners.unshift({ id: me.id, email: me.email ?? '', name: me.name ?? me.email ?? t('mailboxes.currentAccount'), role: 'admin' })
  }
  return owners
})
const ownerItems = computed(() => mailboxOwners.value.map(owner => ({ label: `${owner.name} (${owner.email})`, value: owner.id })))
const domainItems = computed(() => (domains.value?.domains ?? []).map(domain => ({ label: domain.hostname, value: domain.id })))
const typeItems = computed(() => [
  { label: t('mailboxes.personalInbox'), value: 'personal' },
  { label: t('mailboxes.sharedInbox'), value: 'shared' },
])
const domainMap = computed(() => new Map((domains.value?.domains ?? []).map(d => [d.id, d.hostname])))

function pickOwner(id: string | undefined) {
  ownerUserId.value = id
  const owner = mailboxOwners.value.find(item => item.id === id)
  if (owner) displayName.value = owner.name
}

const canCreate = computed(() => (mailboxType.value === 'shared' || !!ownerUserId.value) && !!displayName.value.trim() && !!domainId.value && !!localPart.value && !pending.value)

async function create() {
  pending.value = true
  createError.value = null
  const type = mailboxType.value
  try {
    const json = await api<{ id?: string }>('/api/mailboxes', {
      method: 'POST',
      body: { domainId: domainId.value, ...(type === 'personal' ? { ownerUserId: ownerUserId.value } : {}), localPart: localPart.value, displayName: displayName.value.trim(), type },
    })
    displayName.value = ''
    localPart.value = ''
    domainId.value = undefined
    ownerUserId.value = undefined
    mailboxType.value = 'personal'
    notifyMailboxesChanged()
    createOpen.value = false
    await refresh()
    if (type === 'shared' && json.id) await navigateTo(mailboxLink(json.id), { replace: inModal })
  } catch (error) {
    createError.value = errorMessage(error, t('mailboxes.failed'))
  } finally {
    pending.value = false
  }
}

const STATUS_COLORS: Record<MailboxStatus, 'success' | 'neutral' | 'error'> = { active: 'success', disabled: 'neutral', pendingDeletion: 'error' }
const rows = computed(() => (mailboxes.value?.mailboxes ?? []).map(mailbox => ({ ...mailbox, hostname: mailbox.hostname ?? domainMap.value.get(mailbox.domainId) ?? '?' })))
const columns = 'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 md:grid-cols-[auto_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]'
</script>

<template>
  <form v-if="createOpen" class="space-y-4" @submit.prevent="canCreate && create()">
    <UFormField v-if="mailboxes?.canCreateShared" :label="t('mailboxes.type')">
      <USelect v-model="mailboxType" :items="typeItems" />
    </UFormField>
    <UFormField v-if="mailboxType === 'personal'" :label="t('mailboxes.account')">
      <USelect :model-value="ownerUserId" :items="ownerItems" @update:model-value="pickOwner" />
    </UFormField>
    <UAlert v-else color="info" variant="subtle" :description="t('mailboxes.sharedHint')" />
    <UFormField :label="t('common.name')">
      <UInput v-model="displayName" :placeholder="t('mailboxes.namePlaceholder')" />
    </UFormField>
    <UFormField :label="t('mailboxes.emailAddress')">
      <UFieldGroup class="w-full">
        <UInput v-model="localPart" :placeholder="t('mailboxes.localPlaceholder')" class="min-w-0 flex-1" autocomplete="off" spellcheck="false">
          <template #trailing>
            <span class="text-sm text-muted">@</span>
          </template>
        </UInput>
        <USelect v-model="domainId" :items="domainItems" :placeholder="t('accounts.selectDomain')" :aria-label="t('accounts.domain')" class="w-auto max-w-[55%]" />
      </UFieldGroup>
    </UFormField>
    <UAlert v-if="createError" role="alert" color="error" variant="subtle" :title="createError" />
    <UButton type="submit" :disabled="!canCreate" :loading="pending" :label="pending ? t('accounts.creating') : t('mailboxes.createButton')" />
  </form>

  <div v-else-if="status === 'pending' && !mailboxes" class="space-y-2">
    <USkeleton v-for="n in 3" :key="n" class="h-16 w-full rounded-lg" />
  </div>
  <UEmpty v-else-if="!rows.length" variant="outline" icon="i-lucide-mail" :title="t('mailboxes.none')" />
  <div v-else class="overflow-hidden rounded-lg border border-default bg-default">
    <div :class="columns" class="border-b border-default px-5 py-3 text-xs font-medium uppercase text-muted">
      <span class="w-10" />
      <span>{{ t('common.name') }}</span>
      <span class="hidden md:block">{{ t('mailboxes.type') }}</span>
      <span class="hidden md:block">{{ t('accounts.colStatus') }}</span>
      <span class="hidden md:block">{{ t('mailboxes.colCreated') }}</span>
      <span class="hidden md:block">{{ t('accounts.colLastSignIn') }}</span>
    </div>
    <NuxtLink v-for="mailbox in rows" :key="mailbox.id" :to="mailboxLink(mailbox.id)" :replace="inModal" :class="columns" class="border-b border-default px-5 py-4 transition-colors last:border-b-0 hover:bg-elevated/50">
      <UAvatar :src="mailbox.hasAvatar ? `/api/mailboxes/${mailbox.id}/avatar` : undefined" :alt="getMailboxName(mailbox)" size="lg" />
      <span class="min-w-0">
        <span class="block truncate text-sm font-semibold text-highlighted">{{ getMailboxName(mailbox) }}</span>
        <span class="block truncate text-sm text-muted">{{ getMailboxAddress(mailbox) }}</span>
      </span>
      <span class="hidden md:block">
        <UBadge :color="mailbox.type === 'shared' ? 'primary' : 'neutral'" variant="soft" :label="mailbox.type === 'shared' ? t('mailboxes.sharedInbox') : t('mailboxes.personalInbox')" />
      </span>
      <span class="hidden md:block">
        <UBadge :color="STATUS_COLORS[mailbox.status ?? 'active']" variant="soft" :label="t(`accounts.status.${mailbox.status ?? 'active'}`, { date: '' })" />
      </span>
      <span class="hidden text-sm text-muted md:block">
        <UTooltip v-if="mailbox.createdAt" :text="formatAccountDateTime(mailbox.createdAt)">
          <span>{{ formatAccountDay(mailbox.createdAt) }}</span>
        </UTooltip>
        <template v-else>—</template>
      </span>
      <span class="hidden text-sm text-muted md:block">
        <template v-if="mailbox.type === 'shared'">—</template>
        <UTooltip v-else-if="mailbox.lastSignInAt" :text="formatAccountDateTime(mailbox.lastSignInAt)">
          <span>{{ formatAccountDay(mailbox.lastSignInAt) }}</span>
        </UTooltip>
        <template v-else>{{ t('accounts.neverSignedIn') }}</template>
      </span>
    </NuxtLink>
  </div>
</template>

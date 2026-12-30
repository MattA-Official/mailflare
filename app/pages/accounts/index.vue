<script setup lang="ts">
// Ported from legacy/src/app/(admin)/accounts/page.tsx. The licence overlay and seat counter are
// gone: the fork has no licence gate, so there is no seat limit.
import type { Account, AccountAliasDraft, AccountDomain, AccountSetupOutcome, BulkAccountDraft } from '~/types/admin/system/accounts'
import { accountFieldError } from '~/utils/admin/system/account-field-errors'
import { createAccount, emptyAccountDraft, fetchAccounts, fetchDomains, restoreAccount, updateAccountDisabled } from '~/utils/admin/system/accounts'
import { countResults, fetchSsoInfo, requestSsoSetup, type SetupLinkRow, type SsoInfo } from '~/utils/admin/system/sso-setup'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', requireMailbox: true } })

const { t } = useLanguage()
const currentUser = useCurrentUser()
const route = useRoute()
useHead({ title: () => t('accounts.title') })

const canManage = computed(() => !!currentUser.value && (currentUser.value.isPrimaryAdmin || currentUser.value.canManageUsers))
const canChooseRole = computed(() => !!currentUser.value?.isPrimaryAdmin)

const message = ref<string | null>(null)
const selected = ref<Set<string>>(new Set())
const deleteOpen = ref(false)
const restoringId = ref<string | null>(null)

const createOpen = ref(false)
const saving = ref(false)
const form = reactive({ username: '', domainId: '', role: 'user' as 'admin' | 'user', password: '', resetEmail: '', sendSetupEmail: true, useAllDomains: false, aliases: [] as AccountAliasDraft[] })
const toast = useToast()
const sso = ref<SsoInfo | null>(null)
const ssoLinks = ref<SetupLinkRow[]>([])
// Password sign-in off with single sign-on on: new accounts get a setup link instead of a password.
const ssoSetup = computed(() => !!data.value?.ssoSetup)
const needsPassword = computed(() => !ssoSetup.value && !form.sendSetupEmail)
const needsPersonalEmail = computed(() => !ssoSetup.value && form.sendSetupEmail)
// Bulk create: a table of rows instead of the single form (upstream 6e00211).
const bulkMode = ref(false)
const rows = ref<BulkAccountDraft[]>([emptyAccountDraft()])
watch(createOpen, (open) => {
  if (!open) bulkMode.value = false
})

const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
function rowValid(row: { name?: string, username: string, password: string, resetEmail: string }) {
  return !!row.username.trim() && !accountFieldError('username', row.username) && !accountFieldError('name', row.name ?? '')
    && (!needsPassword.value || row.password.length >= 8)
    && (needsPersonalEmail.value ? looksLikeEmail(row.resetEmail) : !row.resetEmail.trim() || looksLikeEmail(row.resetEmail))
}
const filledRows = computed(() => rows.value.filter(row => row.name.trim() || row.username.trim() || row.password || row.resetEmail.trim()))
const formValid = computed(() => !!form.domainId && (bulkMode.value ? filledRows.value.length > 0 && filledRows.value.every(rowValid) : rowValid(form)))

/** Moves what is typed between the single form and the first table row, so nothing is lost either way. */
function switchMode(toBulk: boolean) {
  if (toBulk) {
    if (form.username || form.password || form.resetEmail) rows.value = [{ ...rows.value[0]!, username: form.username, domainId: form.domainId, password: form.password, resetEmail: form.resetEmail, error: undefined }, ...rows.value.slice(1)]
  }
  else {
    const first = rows.value[0]
    if (first && (first.username || first.password || first.resetEmail)) Object.assign(form, { username: first.username, domainId: first.domainId || form.domainId, password: first.password, resetEmail: first.resetEmail })
  }
  message.value = null
  bulkMode.value = toBulk
}

async function createBulk() {
  if (!filledRows.value.length) {
    message.value = t('accounts.checkDetails')
    return
  }
  saving.value = true
  message.value = null
  const failed: BulkAccountDraft[] = []
  const links: SetupLinkRow[] = []
  let created = 0
  for (const row of filledRows.value) {
    if (!rowValid(row)) {
      failed.push({ ...row, error: t('accounts.bulkRowInvalid') })
      continue
    }
    try {
      const result = await createAccount({
        name: row.name.trim() || undefined,
        username: row.username.trim(),
        domainId: row.domainId || form.domainId,
        ...(needsPassword.value ? { password: row.password } : {}),
        resetEmail: row.resetEmail.trim() || undefined,
        sendSetupEmail: form.sendSetupEmail,
        role: form.role,
        useAllDomains: form.useAllDomains,
        aliases: [],
      })
      created += 1
      if (result.setup?.link && result.account) links.push({ userId: result.account.id, email: result.account.email, link: result.setup.link })
    }
    catch (error) {
      failed.push({ ...row, error: error instanceof Error ? error.message : t('accounts.createFailed') })
    }
  }
  if (created) {
    toast.add({ color: 'success', title: t('accounts.bulkCreated', { count: created }) })
    await loadAccounts()
  }
  if (links.length) ssoLinks.value = links
  rows.value = failed.length ? failed : [emptyAccountDraft(form.domainId)]
  if (!failed.length) createOpen.value = false
  saving.value = false
}
onMounted(async () => {
  sso.value = await fetchSsoInfo()
})

const domainItems = computed(() => domains.value.map(domain => ({ label: domain.hostname, value: domain.id })))
const roleItems = computed(() => [{ label: t('accounts.roleUser'), value: 'user' }, { label: t('accounts.roleAdmin'), value: 'admin' }])
const selectedAccounts = computed(() => accounts.value.filter(account => selected.value.has(account.id)))

const { data, status, error: loadError, refresh: loadAccounts } = useAsyncData('admin-accounts', async () => {
  const [list, domainList] = await Promise.all([fetchAccounts(), fetchDomains()])
  return { accounts: list.accounts ?? [], domains: domainList, ssoSetup: !!list.ssoSetup }
})
const accounts = computed<Account[]>(() => data.value?.accounts ?? [])
const domains = computed<AccountDomain[]>(() => data.value?.domains ?? [])
const loading = computed(() => status.value === 'pending' && !data.value)
watch(loadError, (error) => {
  if (error) message.value = error.message || t('accounts.loadFailed')
})
watch(data, (value, previous) => {
  if (!value || previous) return
  form.domainId = value.domains[0]?.id ?? ''
  // /accounts?new=1 (linked from a mailbox's shared access card) opens the create dialog.
  if (route.query.new && canManage.value) createOpen.value = true
})

async function submit() {
  if (bulkMode.value) return createBulk()
  saving.value = true
  message.value = null
  try {
    const result = await createAccount({
      username: form.username,
      domainId: form.domainId,
      ...(needsPassword.value ? { password: form.password } : {}),
      resetEmail: form.resetEmail.trim() || undefined,
      sendSetupEmail: form.sendSetupEmail,
      role: form.role,
      useAllDomains: form.useAllDomains,
      aliases: form.aliases.map(({ domainId, localPart }) => ({ domainId, localPart })),
    })
    await reportSetup(result.setup)
    Object.assign(form, { username: '', password: '', resetEmail: '', sendSetupEmail: true, useAllDomains: false, aliases: [] })
    createOpen.value = false
    await loadAccounts()
  } catch (error) {
    message.value = error instanceof Error ? error.message : t('accounts.createFailed')
  } finally {
    saving.value = false
  }
}

/** Says how the new person gets in: a setup email, a copied link, or what went wrong. */
async function reportSetup(setup: AccountSetupOutcome | undefined) {
  if (setup?.emailed) {
    toast.add({ color: 'success', title: t('oidc.setupCreated.emailed') })
  } else if (setup?.link) {
    const copied = await navigator.clipboard.writeText(setup.link).then(() => true, () => false)
    if (copied) toast.add({ color: 'success', title: t('oidc.setupCreated.copied') })
    else ssoLinks.value = [{ userId: 'new', email: form.username, link: setup.link }]
  } else if (setup?.error) {
    toast.add({ color: 'error', title: t('oidc.setupCreated.failed') })
  } else if (!ssoSetup.value && form.sendSetupEmail && setup && !setup.emailed) {
    toast.add({ color: 'error', title: t('accounts.setupEmailFailed') })
  }
}

/** Sends the setup link by email, or creates the links to copy, for the selected accounts. */
async function setupSelected(mode: 'email' | 'link') {
  try {
    const result = await requestSsoSetup([...selected.value], mode)
    if (mode === 'link') {
      ssoLinks.value = result.links ?? []
      return
    }
    const counts = countResults(result.results ?? [])
    if (counts.sent) toast.add({ color: 'success', title: t('oidc.admin.sent', { count: counts.sent }) })
    if (counts.no_recovery_email) toast.add({ color: 'error', title: t('oidc.admin.noRecoveryEmail', { count: counts.no_recovery_email }) })
    if (counts.no_sender) toast.add({ color: 'error', title: t('oidc.admin.noSender') })
    if (counts.failed) toast.add({ color: 'error', title: t('oidc.admin.failedCount', { count: counts.failed }) })
  } catch (error) {
    toast.add({ color: 'error', title: error instanceof Error && error.message ? error.message : t('oidc.admin.failed') })
  }
}

/** Disables the selected accounts that are still enabled, one request each. */
async function disableSelected() {
  const targets = selectedAccounts.value.filter(account => !account.disabled && !account.deletedAt)
  if (!targets.length) {
    toast.add({ color: 'error', title: t('accounts.disableNone') })
    return
  }
  let failed = 0
  for (const account of targets) {
    await updateAccountDisabled(account).catch(() => { failed += 1 })
  }
  if (targets.length - failed) toast.add({ color: 'success', title: t('accounts.disabledCount', { count: targets.length - failed }) })
  if (failed) toast.add({ color: 'error', title: t('accounts.disableFailed', { count: failed }) })
  selected.value = new Set()
  await loadAccounts()
}

async function restore(account: Account) {
  restoringId.value = account.id
  message.value = null
  try {
    await restoreAccount(account.id)
    await loadAccounts()
  } catch (error) {
    message.value = error instanceof Error ? error.message : t('accounts.restoreFailed')
  } finally {
    restoringId.value = null
  }
}

async function onDeleted() {
  deleteOpen.value = false
  selected.value = new Set()
  await loadAccounts()
}
</script>

<template>
  <AdminSystemPage id="accounts" :title="t('accounts.title')" :description="t('accounts.description')">
    <template #actions>
      <UButton v-if="canManage" icon="i-lucide-plus" :label="t('accounts.new')" @click="createOpen = true" />
    </template>

    <UAlert v-if="message && !createOpen" role="alert" color="error" variant="subtle" :title="message" />

    <AdminSystemAccountsTable
      v-model:selected="selected"
      :accounts="accounts"
      :current-user-id="currentUser?.id"
      :is-primary-admin="!!currentUser?.isPrimaryAdmin"
      :loading="loading"
      :restoring-id="restoringId"
      :sso="sso"
      @delete-selected="deleteOpen = true"
      @disable-selected="disableSelected"
      @sso-setup="setupSelected"
      @restore="restore"
    />

    <AdminSystemSsoLinksModal :links="ssoLinks" :label="sso?.label ?? 'SSO'" @close="ssoLinks = []" />

    <AdminSystemDeleteAccountsModal v-model:open="deleteOpen" :accounts="selectedAccounts" :candidates="accounts" @deleted="onDeleted" />

    <UModal v-model:open="createOpen" :title="bulkMode ? t('accounts.bulkCreate') : t('accounts.addTitle')" :description="bulkMode ? undefined : t('accounts.addDescription')" :ui="{ content: bulkMode ? 'sm:max-w-3xl' : 'sm:max-w-xl' }">
      <template #actions>
        <UButton v-if="bulkMode" variant="link" size="sm" icon="i-lucide-arrow-left" :label="t('common.back')" :disabled="saving" @click="switchMode(false)" />
        <UButton v-else variant="link" size="sm" trailing-icon="i-lucide-arrow-right" :label="t('accounts.bulkCreate')" :disabled="saving" @click="switchMode(true)" />
      </template>
      <template #body>
        <form class="space-y-4" @submit.prevent="submit">
          <fieldset :disabled="saving" class="space-y-4">
            <AdminSystemCreateAccountsTable v-if="bulkMode" v-model:rows="rows" :needs-password="needsPassword" :domains="domains" :default-domain-id="form.domainId" />
            <template v-else>
              <UFormField :label="t('auth.email')" required :error="accountFieldError('username', form.username) ? t(accountFieldError('username', form.username)!) : undefined">
                <UFieldGroup class="w-full">
                  <UInput v-model="form.username" :placeholder="t('accounts.username')" required class="min-w-0 flex-1" />
                  <UBadge color="neutral" variant="outline" size="lg" label="@" />
                  <USelect v-model="form.domainId" :items="domainItems" :placeholder="t('accounts.selectDomain')" :aria-label="t('accounts.domain')" class="w-auto min-w-0 max-w-[55%]" />
                </UFieldGroup>
              </UFormField>
              <UFormField v-if="needsPassword" :label="t('auth.password')" required :error="accountFieldError('password', form.password) ? t(accountFieldError('password', form.password)!) : undefined">
                <UInput v-model="form.password" type="password" minlength="8" autocomplete="new-password" required />
              </UFormField>
              <UFormField :label="t('oidc.setupCreated.personalEmail')" :required="needsPersonalEmail" :help="ssoSetup ? t('oidc.setupCreated.hint') : undefined" :error="accountFieldError('email', form.resetEmail) ? t(accountFieldError('email', form.resetEmail)!) : undefined">
                <UInput v-model="form.resetEmail" type="email" :required="needsPersonalEmail" class="w-full" />
              </UFormField>
            </template>
            <UFormField v-if="canChooseRole" :label="t('accounts.role')">
              <USelect v-model="form.role" :items="roleItems" />
            </UFormField>
            <USwitch
              v-if="!ssoSetup"
              v-model="form.sendSetupEmail"
              :label="t('accounts.sendEmailUser')"
              :description="t('accounts.sendEmailUserHint')"
            />
            <AdminSystemAccountAliases
              v-model:use-all-domains="form.useAllDomains"
              v-model:aliases="form.aliases"
              :domains="domains"
              :domain-id="form.domainId"
              :username="form.username"
              :show-aliases="!bulkMode"
            />
            <UAlert v-if="message" role="alert" color="error" variant="subtle" :title="message" />
            <UButton type="submit" :loading="saving" :disabled="!formValid" :label="saving ? t('accounts.creating') : bulkMode ? t('accounts.bulk.create', { count: filledRows.length }) : t('accounts.create')" />
          </fieldset>
        </form>
      </template>
    </UModal>
  </AdminSystemPage>
</template>

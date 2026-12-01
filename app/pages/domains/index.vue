<script setup lang="ts">
// Domains admin. Ported from legacy/src/app/(admin)/domains/page.tsx.
import type { MailboxRemovalChoice } from '#lib/domains/deletion-types'
import type { Domain, DomainsResponse, LoginEmailOffer, SetPrimaryOffer, SetPrimaryPreview } from '~/types/admin/email/domains'
import { useAdminConfirm } from '~/utils/admin/email/confirm'
import { errorMessage } from '~/utils/admin/email/domains'
import { ApiError } from '~/utils/auth-client'
import { useSecurityStatus } from '~/utils/settings/account/security-status'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', requireMailbox: true } })

const { t } = useLanguage()
const toast = useToast()
const { confirm } = useAdminConfirm()

const { data, status, refresh } = useAsyncData('admin-domains', () => api<DomainsResponse>('/api/domains?includeDns=true'))
const session = ref<SessionInfo | null>(peekSessionInfo())
onMounted(async () => {
  session.value = await fetchSessionInfo()
})
// Without Cloudflare credentials DNS is managed by hand; on this fork that only happens before setup.
const managesDns = computed(() => session.value?.managesDns ?? true)

const createOpen = ref(false)
const expandedId = ref<string | null>(null)
const removingId = ref<string | null>(null)
// Removing only schedules it; the dialog asks what happens to each mailbox first.
const removeTarget = ref<Domain | null>(null)

function showError(error: unknown, fallback: string) {
  toast.add({ title: errorMessage(error, fallback), color: 'error' })
}

async function remove(domain: Domain, mailboxes: Record<string, MailboxRemovalChoice>) {
  removingId.value = domain.id
  const send = (force: boolean) => api(`/api/domains/${domain.id}`, { method: 'DELETE', body: force ? { mailboxes, force: true, confirm: domain.hostname } : { mailboxes } })
  try {
    try {
      await send(false)
    } catch (error) {
      // A published MTA-STS policy or TLS reporting blocks the removal unless the admin types the host name.
      const code = error instanceof ApiError ? (error.data as { code?: string, error?: string } | null)?.code : undefined
      if (!(error instanceof ApiError) || error.status !== 409 || (code !== 'MTA_STS_PUBLISHED' && code !== 'TLS_RPT_ENABLED')) throw error
      const forced = await confirm({
        title: t('domains.forceRemove'),
        description: t('domains.forceScheduleConfirm', { reason: (error.data as { error?: string } | null)?.error ?? '', host: domain.hostname }),
        requireText: domain.hostname,
        confirmLabel: t('domains.forceRemove'),
        color: 'error',
      })
      if (!forced) return
      await send(true)
    }
    removeTarget.value = null
    if (expandedId.value === domain.id) expandedId.value = null
    await refresh()
  } catch (error) {
    showError(error, t('domains.removeFailed'))
  } finally {
    removingId.value = null
  }
}

async function keep(domain: Domain) {
  removingId.value = domain.id
  try {
    await api(`/api/domains/${domain.id}/deletion`, { method: 'DELETE' })
  } catch (error) {
    showError(error, t('domains.requestFailed'))
  } finally {
    removingId.value = null
    await refresh()
  }
}

// Choosing a primary domain only opens the dialog; nothing changes until it is confirmed there.
const primaryOffer = ref<SetPrimaryOffer | null>(null)
const settingPrimary = ref(false)
// The login email offered after a primary domain change, waiting for the admin to prove it is them.
const loginChange = ref<LoginEmailOffer | null>(null)
const loginChangeOpen = computed({
  get: () => !!loginChange.value,
  set: (open: boolean) => { if (!open) loginChange.value = null },
})
const { status: security } = useSecurityStatus()

async function previewPrimary(domain: Domain) {
  settingPrimary.value = true
  try {
    primaryOffer.value = { domain, ...(await api<SetPrimaryPreview>(`/api/domains/${domain.id}/primary`)) }
  } catch (error) {
    showError(error, t('domains.requestFailed'))
  } finally {
    settingPrimary.value = false
  }
}

async function makePrimary(changeEmail: boolean) {
  const offer = primaryOffer.value
  if (!offer) return
  settingPrimary.value = true
  try {
    await api(`/api/domains/${offer.domain.id}/primary`, { method: 'PUT' })
    primaryOffer.value = null
    loginChange.value = changeEmail ? offer.loginEmail : null
    await refresh()
  } catch (error) {
    showError(error, t('domains.requestFailed'))
  } finally {
    settingPrimary.value = false
  }
}

async function changeLoginEmail(stepUpToken: string) {
  const next = loginChange.value?.next
  if (!next) return
  try {
    // A 401 here means the proof was refused, not that the session ended.
    await api('/api/settings/login-email', { method: 'PATCH', body: { email: next, stepUpToken }, redirectOnUnauthorized: false })
  } catch {
    toast.add({ title: t('domains.loginEmailFailed'), color: 'error' })
    return
  }
  // Reload so everything that shows the account's address picks up the new one.
  window.location.reload()
}
</script>

<template>
  <AppPage id="domains" :title="t('domains.title')" :description="managesDns ? t('domains.descriptionManaged') : t('domains.descriptionManual')">
    <template #actions>
      <AdminEmailDomainCreateModal v-model:open="createOpen" @created="refresh()" />
    </template>
    <div v-if="status === 'pending' && !data" class="space-y-2">
      <USkeleton v-for="n in 3" :key="n" class="h-24 w-full rounded-lg" />
    </div>
    <UEmpty v-else-if="!data?.domains.length" variant="outline" icon="i-lucide-globe" :title="t('domains.none')" />
    <AppList v-else>
      <AdminEmailDomainItemCard
        v-for="domain in data.domains"
        :key="domain.id"
        :item="domain"
        :dns="data.dns?.[domain.id]"
        :expanded="expandedId === domain.id"
        :removing="removingId === domain.id"
        :can-set-primary="data.canSetPrimary"
        :setting-primary="settingPrimary"
        @toggle="expandedId = expandedId === domain.id ? null : domain.id"
        @changed="refresh()"
        @remove="removeTarget = domain"
        @keep="keep(domain)"
        @set-primary="previewPrimary(domain)"
      />
    </AppList>

    <AdminEmailDomainRemoveDialog
      v-if="removeTarget"
      :key="removeTarget.id"
      :domain="removeTarget"
      :busy="removingId === removeTarget.id"
      @close="removeTarget = null"
      @confirm="(mailboxes) => removeTarget && remove(removeTarget, mailboxes)"
    />
    <AdminEmailDomainSetPrimaryDialog :offer="primaryOffer" :busy="settingPrimary" @close="primaryOffer = null" @confirm="makePrimary" />
    <SettingsAccountStepUpDialog
      v-model:open="loginChangeOpen"
      :has-password="security?.passwordSet ?? true"
      :has-passkey="(security?.passkeys.length ?? 0) > 0"
      :require-second-factor="security?.requireSecondFactor ?? false"
      :totp-enabled="security?.totpEnabled ?? false"
      action="account.login_email"
      :on-authorized="changeLoginEmail"
    />
  </AppPage>
</template>

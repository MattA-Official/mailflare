<script setup lang="ts">
// Link or unlink the single sign-on identity. Renders nothing while sign-on is off.
// Ported from upstream src/components/settings/oidc-settings.tsx.
import { authErrorText } from '#lib/auth/error-messages'
import { readOidcReason, type OidcReason } from '#lib/auth/oidc/reasons'
import { ClientRequestError } from '#lib/http/client-error'
import { startOidcLink, unlinkOidc } from '~/utils/settings/account/oidc-settings'
import { useSecurityStatus } from '~/utils/settings/account/security-status'

const { t } = useLanguage()
const toast = useToast()
const { status, refresh } = useSecurityStatus()
const pending = ref<'link' | 'unlink' | null>(null)
const error = ref<string | null>(null)
// Why the last link attempt failed, read from the address; the text needs the provider name, which may load later.
const failure = ref<OidcReason | 'unknown' | null>(null)
// A link or unlink result waiting for the provider name before its toast shows.
const notice = ref<'linked' | 'unlinked' | null>(null)
const oidc = computed(() => status.value?.oidc ?? null)
const label = computed(() => oidc.value?.label ?? '')
// Password sign-in off and no passkey: this link is the only way in, and no step-up could be offered.
const lastMethod = computed(() => !!status.value && !status.value.passwordLoginEnabled && status.value.passkeys.length === 0)
const linkedAt = computed(() => (oidc.value?.linked && oidc.value.linkedAt ? new Date(oidc.value.linkedAt).toLocaleDateString() : null))
const failureText = computed(() => error.value ?? (failure.value && failure.value !== 'unknown'
  ? t(`oidc.reason.${failure.value}`, { label: label.value })
  : failure.value ? t('authError.oidcFailed') : null))
const stepUpOpen = computed({ get: () => pending.value !== null, set: (open) => { if (!open) pending.value = null } })

// A code without its own text falls back to "Could not unlink {label}.", so every text gets the label.
function unlinkErrorText(code: unknown) {
  return authErrorText(code, key => t(key, { label: label.value }), 'oidc.unlinkFailed')
}

// The link callback returns here with ?oidc=linked or ?oidc=error; read it once and drop it.
onMounted(() => {
  const params = new URLSearchParams(window.location.search)
  const outcome = params.get('oidc')
  if (outcome !== 'linked' && outcome !== 'error') return
  const reason = readOidcReason(params.get('reason'))
  params.delete('oidc')
  params.delete('reason')
  const query = params.toString()
  window.history.replaceState(window.history.state, '', window.location.pathname + (query ? `?${query}` : '') + window.location.hash)
  if (outcome === 'linked') {
    void refresh()
    notice.value = 'linked'
  } else {
    failure.value = reason ?? 'unknown'
  }
})

watch([notice, oidc], ([value, current]) => {
  if (!value || !current) return
  toast.add({ color: 'success', title: t(value === 'linked' ? 'oidc.linkedNotice' : 'oidc.unlinkedNotice', { label: current.label }) })
  notice.value = null
}, { immediate: true })

function onUnlink() {
  if (lastMethod.value) error.value = unlinkErrorText('last_method')
  else pending.value = 'unlink'
}

async function authorized(token: string) {
  error.value = null
  failure.value = null
  if (pending.value === 'link') {
    try {
      window.location.assign(await startOidcLink(token))
    } catch (err) {
      error.value = authErrorText(err instanceof ClientRequestError ? err.code : undefined, t, 'authError.oidcFailed')
      pending.value = null
    }
    return
  }
  try {
    await unlinkOidc(token)
    await refresh()
    notice.value = 'unlinked'
  } catch (err) {
    error.value = unlinkErrorText(err instanceof ClientRequestError ? err.code : undefined)
  }
  pending.value = null
}
</script>

<template>
  <div v-if="status && oidc" id="oidc" class="scroll-mt-6 space-y-4">
    <div class="flex items-center justify-between gap-4">
      <div class="min-w-0 flex-1">
        <h3 class="text-sm font-semibold text-highlighted">
          {{ t('oidc.settingsTitle', { label }) }}
        </h3>
        <p class="mt-1 text-sm text-muted">
          {{ linkedAt ? t('oidc.linkedSince', { date: linkedAt }) : t('oidc.settingsDescription', { label }) }}
        </p>
      </div>
      <UButton v-if="oidc.linked" color="error" variant="soft" icon="i-lucide-trash-2" class="shrink-0" :label="t('oidc.unlink')" @click="onUnlink" />
      <UButton v-else class="shrink-0" :label="t('oidc.link', { label })" @click="pending = 'link'" />
    </div>
    <UAlert v-if="failureText" role="alert" color="error" variant="subtle" :title="failureText" />
    <SettingsAccountStepUpDialog
      v-model:open="stepUpOpen"
      :has-password="status.passwordSet"
      :has-passkey="status.passkeys.length > 0"
      :require-second-factor="status.requireSecondFactor"
      :totp-enabled="status.totpEnabled"
      :action="pending === 'unlink' ? 'oidc.unlink' : 'oidc.link'"
      :title="t(pending === 'unlink' ? 'oidc.unlinkStepUpTitle' : 'oidc.linkStepUpTitle', { label })"
      :description="t(pending === 'unlink' ? 'oidc.unlinkStepUpDescription' : 'oidc.linkStepUpDescription', { label })"
      :on-authorized="authorized"
    />
  </div>
</template>

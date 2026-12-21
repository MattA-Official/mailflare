<script setup lang="ts">
// Password controls that understand passkey-only accounts: set one, change it, or remove it once
// another sign-in method exists. Ported from legacy/src/components/settings/password-settings.tsx.
import * as z from 'zod'
import { authErrorText } from '#lib/auth/error-messages'
import { ClientRequestError } from '#lib/http/client-error'
import type { PasskeyPolicyChoice } from '~/types/settings/account'
import { updatePassword } from '~/utils/settings/account/account'
import { removePassword, setPassword } from '~/utils/settings/account/passkey-settings'
import { useSecurityStatus } from '~/utils/settings/account/security-status'

const { t } = useLanguage()
const toast = useToast()
const { status, error: loadFailed, refresh: refreshSecurityStatus } = useSecurityStatus()

const state = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' })
// Both forms check the new password the same way; changing one also needs the current password.
function passwordSchema(current: boolean) {
  return z.object({
    currentPassword: current ? z.string().min(1) : z.string(),
    newPassword: z.string().min(8, t('auth.passwordTooShort')),
    confirmPassword: z.string(),
  }).refine(value => value.newPassword === value.confirmPassword, { message: t('settings.password.mismatch'), path: ['confirmPassword'] })
}
const changeSchema = computed(() => passwordSchema(true))
const newPasswordSchema = computed(() => passwordSchema(false))
const error = ref<string | null>(null)
const busy = ref(false)
const pending = ref<'set' | 'remove' | 'change' | null>(null)
const confirmRemove = ref(false)
const passwordProof = ref<string | null>(null)

const hasPasskeys = computed(() => (status.value?.passkeys.length ?? 0) > 0)
const stepUpOpen = computed({
  get: () => pending.value !== null,
  set: (value) => { if (!value) pending.value = null },
})
const choiceOpen = computed({ get: () => passwordProof.value !== null, set: () => {} })

function failure(err: unknown) {
  return authErrorText(err instanceof ClientRequestError ? err.code : undefined, t, 'settings.password.failed')
}

async function saveChange(stepUpToken?: string) {
  await updatePassword(state.currentPassword, state.newPassword, stepUpToken)
  Object.assign(state, { currentPassword: '', newPassword: '', confirmPassword: '' })
  toast.add({ title: t('settings.password.changed'), color: 'success' })
  await refreshSecurityStatus()
}

async function change() {
  error.value = null
  // With a second factor required, changing the password asks for it first.
  if (status.value?.requireSecondFactor) {
    pending.value = 'change'
    return
  }
  busy.value = true
  try {
    await saveChange()
  } catch (err) {
    error.value = failure(err)
  } finally {
    busy.value = false
  }
}

function requestSet() {
  error.value = null
  pending.value = 'set'
}

async function authorized(token: string) {
  error.value = null
  if (pending.value === 'set') {
    // Setting a password first asks what the account should require; the token is spent then.
    passwordProof.value = token
    pending.value = null
    return
  }
  if (pending.value === 'change') {
    await saveChange(token)
    pending.value = null
    return
  }
  await removePassword(token)
  toast.add({ title: t('passkey.passwordRemoved'), color: 'success' })
  await refreshSecurityStatus()
  pending.value = null
}

async function choosePasswordPolicy(choice: PasskeyPolicyChoice) {
  if (!passwordProof.value || busy.value) return
  if (choice === 'passkey-only') {
    passwordProof.value = null
    Object.assign(state, { newPassword: '', confirmPassword: '' })
    return
  }
  busy.value = true
  error.value = null
  try {
    await setPassword(state.newPassword, passwordProof.value, choice === 'password-and-passkey')
    toast.add({ title: t('passkey.passwordSet'), color: 'success' })
    Object.assign(state, { newPassword: '', confirmPassword: '' })
    await refreshSecurityStatus()
  } catch (err) {
    error.value = failure(err)
    await refreshSecurityStatus()
  } finally {
    passwordProof.value = null
    busy.value = false
  }
}
</script>

<template>
  <p v-if="!status" :role="loadFailed ? 'alert' : undefined" class="text-sm text-muted">
    {{ loadFailed ? t('settings.password.failed') : t('mfa.loading') }}
  </p>
  <p v-else-if="status.passwordLoginEnabled === false" class="text-sm text-muted">
    {{ t('settings.password.disabledNotice') }}
  </p>
  <div v-else class="space-y-4">
    <UForm v-if="status.passwordSet" :schema="changeSchema" :state="state" class="space-y-4" @submit="change">
      <UFormField :label="t('settings.password.current')" name="currentPassword">
        <UInput id="currentPassword" v-model="state.currentPassword" type="password" autocomplete="current-password" required />
      </UFormField>
      <UFormField :label="t('settings.password.new')" name="newPassword">
        <UInput id="newPassword" v-model="state.newPassword" type="password" autocomplete="new-password" required />
      </UFormField>
      <UFormField :label="t('settings.password.confirm')" name="confirmPassword">
        <UInput id="confirmPassword" v-model="state.confirmPassword" type="password" autocomplete="new-password" required />
      </UFormField>
      <div class="flex flex-wrap items-center gap-3">
        <UButton type="submit" :disabled="busy" :label="busy ? t('settings.password.changing') : t('settings.password.change')" />
        <UButton
          color="neutral"
          variant="outline"
          :disabled="busy || !hasPasskeys"
          :title="hasPasskeys ? undefined : t('passkey.addBeforeRemovingPassword')"
          :label="t('passkey.removePassword')"
          @click="confirmRemove = true"
        />
      </div>
      <p v-if="!hasPasskeys" class="text-xs leading-5 text-muted">
        {{ t('passkey.addBeforeRemovingPassword') }}
      </p>
      <!-- Without a second step the password is the weakest factor, so passkey-only is the better account. -->
      <p v-else-if="!status.requireSecondFactor" class="text-xs leading-5 text-muted">
        {{ t('passkey.removePasswordRecommended') }}
      </p>
    </UForm>

    <UForm v-else :schema="newPasswordSchema" :state="state" class="space-y-4" @submit="requestSet">
      <p class="text-sm text-muted">
        {{ t('passkey.noPassword') }}
      </p>
      <UFormField :label="t('settings.password.new')" name="newPassword">
        <UInput id="setPassword" v-model="state.newPassword" type="password" autocomplete="new-password" required />
      </UFormField>
      <UFormField :label="t('settings.password.confirm')" name="confirmPassword">
        <UInput id="setPasswordConfirm" v-model="state.confirmPassword" type="password" autocomplete="new-password" required />
      </UFormField>
      <UButton type="submit" icon="i-lucide-key-round" :disabled="busy" :label="t('passkey.setPassword')" />
    </UForm>

    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />

    <UModal v-model:open="confirmRemove" :title="t('passkey.removePasswordTitle')" :description="t('passkey.removePasswordDescription')">
      <template #body>
        <p class="text-sm leading-6 text-muted">
          {{ t('passkey.lostAllHint') }}
        </p>
      </template>
      <template #footer>
        <UButton color="neutral" variant="outline" :label="t('common.cancel')" @click="confirmRemove = false" />
        <UButton color="error" :label="t('passkey.removePassword')" @click="confirmRemove = false; pending = 'remove'" />
      </template>
    </UModal>

    <SettingsAccountStepUpDialog
      v-model:open="stepUpOpen"
      :has-password="status.passwordSet"
      :has-passkey="hasPasskeys"
      :require-second-factor="status.requireSecondFactor"
      :totp-enabled="status.totpEnabled"
      :action="pending === 'set' ? 'password.set' : pending === 'change' ? 'password.change' : 'password.remove'"
      :on-authorized="authorized"
    />
    <SettingsAccountPasskeyFirstChoice
      v-model:open="choiceOpen"
      context="add-password"
      :totp-enabled="status.totpEnabled"
      :busy="busy"
      @choose="choosePasswordPolicy"
    />
  </div>
</template>

<script setup lang="ts">
// Name and picture of the selected inbox, plus the account's recovery email when that inbox is the
// primary one. Ported from legacy/src/components/settings/profile-form.tsx.
import { dispatchProfileNameChanged } from '#lib/profile/name-client'
import { updateProfile } from '~/utils/settings/account/account'
import { getMailboxAddress, updateCurrentMailboxName } from '~/utils/settings/account/mailbox'
import { useSecurityStatus } from '~/utils/settings/account/security-status'

const props = defineProps<{ initialResetEmail: string }>()
const { t } = useLanguage()
const toast = useToast()
const { selectedMailbox, setSelectedMailbox, isLoading } = useSelectedMailbox()

const resetEmail = ref(props.initialResetEmail)
// The new address waits here until the password or passkey confirmation.
const pendingEmail = ref<string | null>(null)
const recoveryStatus = ref<string | null>(null)
const { status: securityStatus } = useSecurityStatus()

// Name and avatar belong to the selected inbox. Only the primary inbox is the account itself, so
// the recovery email applies to it alone.
const isPrimary = computed(() => !!selectedMailbox.value?.isPrimary && selectedMailbox.value.type === 'personal')
const canManage = computed(() => selectedMailbox.value?.permission === 'full_access')
const address = computed(() => selectedMailbox.value ? getMailboxAddress(selectedMailbox.value) : '')

async function saveName(next: string) {
  const mailbox = selectedMailbox.value
  if (!mailbox) return
  const updated = await updateCurrentMailboxName(mailbox.id, next)
  setSelectedMailbox({ ...mailbox, ...updated })
  // The primary inbox is the account, so its name is the profile name.
  if (isPrimary.value) dispatchProfileNameChanged(updated.displayName ?? '')
  toast.add({ title: t('common.saved'), color: 'success' })
}

// Changing where password-reset mail goes asks for the password or a passkey first.
function askRecovery(next: string) {
  recoveryStatus.value = null
  pendingEmail.value = next
}

const confirmingRecovery = computed({
  get: () => pendingEmail.value !== null,
  set: (open: boolean) => { if (!open) pendingEmail.value = null }
})

async function saveRecovery(stepUpToken: string) {
  if (pendingEmail.value === null) return
  recoveryStatus.value = null
  try {
    resetEmail.value = await updateProfile(pendingEmail.value, stepUpToken)
    toast.add({ title: t('common.saved'), color: 'success' })
  } catch (error) {
    recoveryStatus.value = error instanceof Error ? error.message : t('settings.profile.recoveryFailed')
  }
}
</script>

<template>
  <p v-if="!isLoading && !selectedMailbox" class="text-sm text-muted">
    {{ t('settings.signature.selectInbox') }}
  </p>
  <div v-else>
    <SettingsMailSettingRow :title="t('settings.profile.pictureTitle')" :description="t('settings.profile.pictureDescription')">
      <div class="flex md:justify-end">
        <SettingsAccountProfileAvatarForm
          v-if="selectedMailbox && !isLoading"
          :key="selectedMailbox.id"
          :mailbox-id="selectedMailbox.id"
          :initial-has-avatar="!!selectedMailbox.hasAvatar"
          :name="selectedMailbox.displayName || selectedMailbox.localPart"
          :color-seed="address"
        />
        <USkeleton v-else class="size-24 rounded-full" />
      </div>
    </SettingsMailSettingRow>
    <USkeleton v-if="isLoading || !selectedMailbox" class="h-14 w-full" />
    <SettingsEditableRow
      v-else
      id="name"
      autocomplete="name"
      :title="t('common.name')"
      :value="selectedMailbox.displayName ?? ''"
      :placeholder="selectedMailbox.localPart"
      :required="isPrimary"
      :disabled="!canManage"
      :save="saveName"
    />
    <SettingsMailSettingRow :title="t('settings.profile.currentEmail')" wide>
      <p class="break-all text-right text-sm text-muted">{{ address }}</p>
    </SettingsMailSettingRow>
    <SettingsEditableRow
      v-if="isPrimary"
      id="resetEmail"
      type="email"
      autocomplete="email"
      :title="t('settings.profile.recoveryTitle')"
      :description="t('settings.profile.recoveryDescription')"
      :value="resetEmail"
      placeholder="recovery@example.com"
      :save="askRecovery"
    >
      <template v-if="recoveryStatus" #description>
        <p role="alert" class="text-sm text-error">{{ recoveryStatus }}</p>
      </template>
    </SettingsEditableRow>
    <SettingsAccountStepUpDialog
      v-model:open="confirmingRecovery"
      :has-password="securityStatus?.passwordSet ?? true"
      :has-passkey="(securityStatus?.passkeys.length ?? 0) > 0"
      :require-second-factor="securityStatus?.requireSecondFactor ?? false"
      :totp-enabled="securityStatus?.totpEnabled ?? false"
      action="profile.recovery_email"
      :on-authorized="saveRecovery"
    />
  </div>
</template>

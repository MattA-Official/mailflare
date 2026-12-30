<script setup lang="ts">
// Lists, checks, adds, renames and removes passkeys, and offers the policy choice after the first
// one. Ported from legacy/src/components/settings/passkey-settings.tsx.
import { browserSupportsWebAuthn } from '@simplewebauthn/browser'
import { authErrorText } from '#lib/auth/error-messages'
import { isPasskeyCancellation, isPasskeyUnsupported } from '#lib/auth/webauthn/browser-errors'
import type { StepUpAction } from '#lib/auth/webauthn/step-up-types'
import { ClientRequestError } from '#lib/http/client-error'
import type { PasskeyPolicyChoice, PasskeySummary } from '~/types/settings/account'
import { disableMfa } from '~/utils/settings/account/account'
import { addPasskey, checkPasskey, passkeyProvider, removePasskey, removePassword, renamePasskey, setSecondFactorRequirement } from '~/utils/settings/account/passkey-settings'
import { useSecurityStatus } from '~/utils/settings/account/security-status'
import type { TableColumn, TableRow } from '@nuxt/ui'
import { formatTableDate } from '#lib/time/utils'

/** The security changes the first-passkey choice can ask for, in order. */
type PolicyStep = 'mfa.disable' | 'password.remove' | 'second_factor.toggle'
type PendingAction
  = | { type: 'add', name: string, first: boolean, hadPassword: boolean }
    | { type: 'remove', id: string, name: string }
    | { type: 'policy', steps: PolicyStep[], index: number }

const { t } = useLanguage()
const { status, error: loadFailed, refresh: refreshSecurityStatus } = useSecurityStatus()

const addOpen = ref(false)
const name = ref('')
const pending = ref<PendingAction | null>(null)
const confirmRemove = ref<{ id: string, name: string } | null>(null)
const rename = ref<{ id: string, name: string } | null>(null)
const renameError = ref<string | null>(null)
const renaming = ref(false)
const checking = ref(false)
const checkedId = ref<string | null>(null)
const checkError = ref<string | null>(null)
const choiceOpen = ref(false)
const notice = ref<string | null>(null)
/** Set when the step that just finished enrolled the first passkey. */
let choiceAfterAdd = false

// Keep the recognition badge long enough to notice, then return the list to its resting state.
let checkedTimer: ReturnType<typeof setTimeout> | undefined
watch(checkedId, (id) => {
  clearTimeout(checkedTimer)
  if (id) checkedTimer = setTimeout(() => { checkedId.value = null }, 10_000)
})
onBeforeUnmount(() => clearTimeout(checkedTimer))

const passkeys = computed(() => status.value?.passkeys ?? [])

function displayName(passkey: Readonly<PasskeySummary>) {
  if (passkey.name.trim()) return passkey.name
  return passkeyProvider(passkey.aaguid) ?? t('passkey.defaultName', { date: new Date(passkey.createdAt).toLocaleDateString() })
}

function codeText(err: unknown, fallback: Parameters<typeof authErrorText>[2]) {
  return authErrorText(err instanceof ClientRequestError ? err.code : undefined, t, fallback)
}

async function onCheck() {
  if (!browserSupportsWebAuthn()) {
    checkError.value = t('passkey.browserUnsupported')
    return
  }
  checking.value = true
  checkError.value = null
  checkedId.value = null
  try {
    checkedId.value = await checkPasskey()
    await refreshSecurityStatus()
  } catch (err) {
    if (isPasskeyCancellation(err)) return
    checkError.value = isPasskeyUnsupported(err) ? t('passkey.browserUnsupported') : codeText(err, 'passkey.verifyFailed')
  } finally {
    checking.value = false
  }
}

/** Runs the confirmed change. Returning true keeps the step-up dialog open for the next step. */
async function authorized(token: string): Promise<boolean> {
  const action = pending.value
  if (!action) return false
  try {
    if (action.type === 'add') {
      await addPasskey(action.name, token)
      name.value = ''
      await refreshSecurityStatus()
      choiceAfterAdd = action.first && action.hadPassword
    } else if (action.type === 'remove') {
      await removePasskey(action.id, token)
      await refreshSecurityStatus()
    } else {
      const step = action.steps[action.index]
      if (step === 'mfa.disable') {
        await disableMfa({ stepUpToken: token })
        await refreshSecurityStatus()
        notice.value = t('passkey.authenticatorOffNotice')
      } else if (step === 'password.remove') {
        await removePassword(token)
        await refreshSecurityStatus()
      } else {
        await setSecondFactorRequirement(true, token)
        await refreshSecurityStatus()
      }
      if (action.index + 1 < action.steps.length) {
        pending.value = { ...action, index: action.index + 1 }
        return true
      }
    }
  } catch (err) {
    // The server may have applied part of the change; re-read the state before another attempt.
    await refreshSecurityStatus()
    throw err
  }
  return false
}

function choose(choice: PasskeyPolicyChoice) {
  choiceOpen.value = false
  if (choice === 'keep') return
  if (choice === 'password-and-passkey') {
    pending.value = { type: 'policy', steps: ['second_factor.toggle'], index: 0 }
    return
  }
  // The authenticator goes first so the password removal leaves no second-factor requirement behind.
  const steps: PolicyStep[] = status.value?.totpEnabled ? ['mfa.disable', 'password.remove'] : ['password.remove']
  pending.value = { type: 'policy', steps, index: 0 }
}

async function submitRename() {
  if (!rename.value) return
  renaming.value = true
  renameError.value = null
  try {
    await renamePasskey(rename.value.id, rename.value.name)
    rename.value = null
    await refreshSecurityStatus()
  } catch (err) {
    renameError.value = codeText(err, 'passkey.renameFailed')
  } finally {
    renaming.value = false
  }
}

function submitAdd() {
  if (!status.value) return
  addOpen.value = false
  pending.value = { type: 'add', name: name.value.trim(), first: passkeys.value.length === 0, hadPassword: status.value.passwordSet }
}

function startRemove() {
  if (!confirmRemove.value) return
  const target = confirmRemove.value
  confirmRemove.value = null
  pending.value = { type: 'remove', ...target }
}

// Password accounts can fall back to password sign-in; passkey-only accounts cannot.
const canRemove = computed(() => passkeys.value.length > 1 || !!status.value?.passwordSet)
const warnsLastSecondFactor = computed(() => !!status.value && passkeys.value.length === 1 && status.value.passwordSet && status.value.requireSecondFactor && !status.value.totpEnabled)
const checkedPasskey = computed(() => checkedId.value ? passkeys.value.find(passkey => passkey.id === checkedId.value) ?? null : null)

const policy = computed(() => pending.value?.type === 'policy' ? pending.value : null)
const policyStep = computed(() => policy.value ? policy.value.steps[policy.value.index] : null)
const stepUpAction = computed<StepUpAction>(() => pending.value?.type === 'add'
  ? 'passkey.add'
  : pending.value?.type === 'remove' ? 'passkey.remove' : policyStep.value ?? 'passkey.add')
const stepUpTitle = computed(() => {
  if (!policy.value) return undefined
  if (policyStep.value === 'mfa.disable') return t('mfa.turnOffTitle')
  if (policyStep.value === 'password.remove') return t('passkey.removePasswordTitle')
  return t('twoStep.requireTitle')
})
const stepUpDescription = computed(() => {
  if (!policy.value) return undefined
  if (policyStep.value === 'mfa.disable') return t('mfa.turnOffDescription')
  if (policyStep.value === 'password.remove') return t('passkey.removePasswordDescription')
  return t('twoStep.requireDescription')
})
const stepUpStep = computed(() => policy.value && policy.value.steps.length > 1 ? { current: policy.value.index + 1, total: policy.value.steps.length } : undefined)

const stepUpOpen = computed({
  get: () => pending.value !== null,
  set(value) {
    if (value) return
    pending.value = null
    if (!choiceAfterAdd) return
    choiceAfterAdd = false
    choiceOpen.value = true
  },
})
// Removal is destructive, so the dialog opens with Cancel focused (as upstream's Radix dialog did).
const removeCancel = useTemplateRef<{ $el: HTMLElement }>('removeCancel')
const removeContent = {
  onOpenAutoFocus: (event: Event) => {
    event.preventDefault()
    nextTick(() => removeCancel.value?.$el?.focus())
  },
}
const columns = computed<TableColumn<PasskeySummary>[]>(() => [
  { id: 'name', header: t('common.name'), meta: { class: { td: 'w-full' } } },
  { id: 'created', header: t('passkey.colCreated'), meta: { class: { th: 'whitespace-nowrap', td: 'whitespace-nowrap text-muted' } } },
  { id: 'lastUsed', header: t('passkey.colLastUsed'), meta: { class: { th: 'whitespace-nowrap', td: 'whitespace-nowrap text-muted' } } },
  { id: 'actions', header: () => h('span', { class: 'sr-only' }, t('common.actions')), meta: { class: { td: 'text-end whitespace-nowrap' } } },
])

function backedUpTo(passkey: PasskeySummary) {
  const provider = passkeyProvider(passkey.aaguid)
  return provider ? t('passkey.backedUpTo', { provider }) : t('passkey.backedUpLabel')
}

const removeOpen = computed({ get: () => confirmRemove.value !== null, set: (v) => { if (!v) confirmRemove.value = null } })
const renameOpen = computed({ get: () => rename.value !== null, set: (v) => { if (!v) rename.value = null } })
</script>

<template>
  <p v-if="!status" :role="loadFailed ? 'alert' : undefined" class="text-sm text-muted">
    {{ loadFailed ? t('passkey.loadFailed') : t('mfa.loading') }}
  </p>
  <div v-else class="space-y-5">
    <div class="rounded-lg bg-elevated/50 p-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex min-w-0 items-start gap-3">
          <UIcon v-if="passkeys.length" name="i-lucide-shield-check" class="mt-0.5 size-5 shrink-0 text-success" />
          <UIcon v-else name="i-lucide-shield-off" class="mt-0.5 size-5 shrink-0 text-dimmed" />
          <p class="text-sm font-medium text-highlighted">
            {{ passkeys.length === 0 ? t('passkey.none') : t('passkey.count', { count: passkeys.length }) }}
          </p>
        </div>
        <div class="flex shrink-0 flex-wrap items-center gap-2">
          <UButton
            v-if="passkeys.length"
            color="neutral"
            variant="outline"
            icon="i-lucide-circle-check"
            :disabled="checking"
            :label="checking ? t('common.pleaseWait') : t('passkey.check')"
            @click="onCheck"
          />
          <UButton icon="i-lucide-plus" :label="t('passkey.add')" @click="addOpen = true" />
        </div>
      </div>
      <UAlert v-if="checkError" role="alert" color="error" variant="subtle" :title="checkError" class="mt-3" />
      <p v-if="checkedPasskey" role="status" aria-live="polite" class="sr-only">
        {{ t('passkey.justVerified') }}: {{ displayName(checkedPasskey) }}
      </p>
    </div>

    <p v-if="notice" role="status" class="text-sm text-muted">
      {{ notice }}
    </p>

    <UTable
      v-if="passkeys.length"
      :data="passkeys"
      :columns="columns"
      :ui="{ td: 'text-default' }"
      :meta="{ class: { tr: (row: TableRow<PasskeySummary>) => (checkedId === row.original.id ? 'bg-success/10 transition-colors' : 'transition-colors') } }"
    >
      <template #name-cell="{ row }">
        <span class="flex flex-wrap items-center gap-2">
          <span class="truncate font-semibold text-highlighted" :title="displayName(row.original)">{{ displayName(row.original) }}</span>
          <UTooltip v-if="row.original.backedUp" :text="backedUpTo(row.original)">
            <UIcon name="i-lucide-cloud" class="size-4 shrink-0 text-muted" :aria-label="t('passkey.backedUp')" />
          </UTooltip>
          <UBadge v-if="checkedId === row.original.id" color="success" variant="subtle" icon="i-lucide-circle-check" :label="t('passkey.justVerified')" />
        </span>
      </template>
      <template #created-cell="{ row }">
        {{ formatTableDate(row.original.createdAt) }}
      </template>
      <template #lastUsed-cell="{ row }">
        {{ row.original.lastUsedAt ? formatTableDate(row.original.lastUsedAt) : t('passkey.neverUsedShort') }}
      </template>
      <template #actions-cell="{ row }">
        <UTooltip :text="t('common.edit')">
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            icon="i-lucide-pencil"
            :aria-label="t('passkey.renameLabel', { name: displayName(row.original) })"
            @click="renameError = null; rename = { id: row.original.id, name: displayName(row.original) }"
          />
        </UTooltip>
        <UTooltip :text="canRemove ? t('passkey.remove') : t('passkey.lastMethodHint')">
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            icon="i-lucide-trash-2"
            :disabled="!canRemove"
            :aria-label="t('passkey.removeLabel', { name: displayName(row.original) })"
            @click="confirmRemove = { id: row.original.id, name: displayName(row.original) }"
          />
        </UTooltip>
      </template>
    </UTable>

    <UModal v-model:open="addOpen" :title="t('passkey.addTitle')" :description="t('passkey.addDescription')">
      <template #body>
        <form class="space-y-4" @submit.prevent="submitAdd">
          <UFormField :label="t('passkey.nameOptional')" :help="t('passkey.nameHint')" name="new-passkey-name">
            <UInput id="new-passkey-name" v-model="name" :maxlength="100" autocomplete="off" :placeholder="t('passkey.namePlaceholder')" autofocus />
          </UFormField>
          <UButton type="submit" :label="t('common.continue')" />
        </form>
      </template>
    </UModal>

    <UModal v-model:open="removeOpen" :content="removeContent" :title="t('passkey.removeTitle')" :description="t('passkey.removeDescription', { name: confirmRemove?.name ?? '' })">
      <template v-if="warnsLastSecondFactor" #body>
        <UAlert color="warning" variant="subtle" icon="i-lucide-triangle-alert" role="alert" :description="t('passkey.removeLastSecondFactorWarning')" />
      </template>
      <template #footer>
        <UButton ref="removeCancel" color="neutral" variant="outline" :label="t('common.cancel')" @click="confirmRemove = null" />
        <UButton color="error" :label="t('passkey.remove')" @click="startRemove" />
      </template>
    </UModal>

    <UModal v-model:open="renameOpen" :title="t('passkey.renameTitle')" :description="t('passkey.renameDescription')">
      <template #body>
        <form v-if="rename" class="space-y-4" @submit.prevent="submitRename">
          <UFormField :label="t('passkey.name')" name="rename-passkey">
            <UInput id="rename-passkey" v-model="rename.name" :maxlength="100" required autofocus />
          </UFormField>
          <UAlert v-if="renameError" role="alert" color="error" variant="subtle" :title="renameError" />
          <UButton type="submit" :disabled="renaming" :label="renaming ? t('common.pleaseWait') : t('common.save')" />
        </form>
      </template>
    </UModal>

    <SettingsAccountPasskeyFirstChoice v-model:open="choiceOpen" :totp-enabled="status.totpEnabled" @choose="choose" />

    <SettingsAccountStepUpDialog
      v-model:open="stepUpOpen"
      :has-password="status.passwordSet"
      :has-passkey="passkeys.length > 0"
      :require-second-factor="status.requireSecondFactor"
      :totp-enabled="status.totpEnabled"
      :action="stepUpAction"
      :title="stepUpTitle"
      :description="stepUpDescription"
      :step="stepUpStep"
      :on-authorized="authorized"
    />
  </div>
</template>

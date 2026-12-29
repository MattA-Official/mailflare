<script setup lang="ts">
// Per-mailbox Promotions mode. Ported from upstream's src/components/settings/promotions-settings.tsx.
import { useIntervalFn } from '@vueuse/core'
import { dispatchMessagesChanged } from '#lib/messages/change-events'
import { canManagePromotions, getBackfillNotice, getModeErrorKey, PROMOTION_MODE_OPTIONS, type BackfillState, type PromotionModeValue } from '#lib/promotions/ui-utils'
import { getMailboxAddress, type MailboxOption } from '~/composables/useSelectedMailbox'

type MailboxState = { status: 'loading' | 'ready' | 'error', mode: PromotionModeValue, backfill: BackfillState | null, saving: boolean, error: string | null }
type PromotionsResponse = { mode?: PromotionModeValue, backfill?: BackfillState, error?: string, code?: string }

const POLL_MS = 5000
const INITIAL_STATE: MailboxState = { status: 'loading', mode: 'off', backfill: null, saving: false, error: null }
const MODE_HELP = {
  off: 'settings.promotions.helpOff',
  show: 'settings.promotions.helpShow',
  separate: 'settings.promotions.helpSeparate',
} as const

const { t } = useLanguage()
const settingsLink = useSettingsLink()
const { mailboxes, isLoading } = useSelectedMailbox()
const states = ref<Record<string, MailboxState>>({})
const modeItems = computed(() => PROMOTION_MODE_OPTIONS.map(option => ({ value: option.value, label: t(option.labelKey) })))

function patch(id: string, next: Partial<MailboxState>) {
  states.value = { ...states.value, [id]: { ...INITIAL_STATE, ...states.value[id], ...next } }
}

async function load(id: string, quiet = false) {
  try {
    const response = await authFetch(`/api/mailboxes/${id}/promotions`)
    const data = await response.json().catch(() => ({})) as PromotionsResponse
    if (!response.ok || !data.mode) throw new Error(data.error ?? 'load failed')
    patch(id, { status: 'ready', mode: data.mode, backfill: data.backfill ?? null, ...(quiet ? {} : { error: null }) })
  } catch {
    if (!quiet) patch(id, { status: 'error' })
  }
}

watch(() => mailboxes.value.map(mailbox => mailbox.id).join(','), (ids) => {
  for (const id of ids ? ids.split(',') : []) void load(id)
}, { immediate: true })

// Progress text follows the background sort while the page is open; nothing runs once every job is idle, done or failed.
const isWorking = (state: MailboxState) => state.backfill?.status === 'pending' || state.backfill?.status === 'running'
const working = computed(() => Object.values(states.value).some(isWorking))
const { pause, resume } = useIntervalFn(() => {
  if (document.visibilityState !== 'visible') return
  for (const [id, state] of Object.entries(states.value)) {
    if (isWorking(state)) void load(id, true)
  }
}, POLL_MS, { immediate: false })
watch(working, value => value ? resume() : pause(), { immediate: true })

async function save(id: string, mode: PromotionModeValue) {
  patch(id, { saving: true, error: null })
  try {
    const response = await authFetch(`/api/mailboxes/${id}/promotions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    })
    const data = await response.json().catch(() => ({})) as PromotionsResponse
    if (!response.ok || !data.mode) {
      patch(id, { saving: false, error: t(getModeErrorKey(response.status, data.code)) })
      return
    }
    patch(id, { saving: false, mode: data.mode, backfill: data.backfill ?? null })
    // The nav entry, counts and Inbox contents all depend on the mode.
    dispatchMessagesChanged()
  } catch {
    patch(id, { saving: false, error: t('settings.promotions.saveFailed') })
  }
}

function notice(mailbox: MailboxOption) {
  const state = states.value[mailbox.id]
  // An off mailbox has nothing to report, even when an earlier sort failed.
  return state?.status === 'ready' && state.mode !== 'off' ? getBackfillNotice(state.backfill) : { kind: 'none' as const }
}

/** The 90-day sort's progress line, or null. */
function progressText(mailbox: MailboxOption): string | null {
  const current = notice(mailbox)
  if (current.kind === 'pending') return t(current.key)
  if (current.kind === 'running' || current.kind === 'done') return t(current.key, current.vars)
  return null
}

/** The failed sort's message, or null. */
function failureText(mailbox: MailboxOption): string | null {
  const current = notice(mailbox)
  return current.kind === 'failed' ? `${t(current.key)}${current.error ? ` ${current.error}` : ''}` : null
}
</script>

<template>
  <USkeleton v-if="isLoading" class="h-20 rounded-xl" />
  <p v-else-if="mailboxes.length === 0" class="text-sm text-muted">
    {{ t('settings.promotions.noMailboxes') }}
  </p>
  <div v-else class="space-y-3">
    <div v-for="mailbox in mailboxes" :key="mailbox.id" class="rounded-xl bg-elevated/50 p-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <span :id="`promotions-${mailbox.id}-label`" class="min-w-0 truncate text-sm font-medium text-highlighted">{{ getMailboxAddress(mailbox) }}</span>
        <USkeleton v-if="!states[mailbox.id] || states[mailbox.id]!.status === 'loading'" class="h-8 w-56" />
        <span v-else-if="states[mailbox.id]!.status === 'error'" class="flex items-center gap-3 text-sm text-error">
          <span role="alert">{{ t('settings.promotions.loadFailed') }}</span>
          <UButton color="neutral" variant="outline" size="sm" :label="t('settings.promotions.reload')" @click="load(mailbox.id)" />
        </span>
        <span v-else class="flex w-full flex-wrap items-center justify-end gap-4 sm:w-auto">
          <ULink v-if="states[mailbox.id]!.mode !== 'off'" :to="settingsLink(`inbox/subscriptions/all/${mailbox.id}`)" replace class="text-sm font-medium whitespace-nowrap text-primary hover:underline">
            {{ t('settings.promotions.viewSubscriptions') }}
          </ULink>
          <USelect
            :model-value="states[mailbox.id]!.mode"
            :items="modeItems"
            :disabled="!canManagePromotions(mailbox.permission) || states[mailbox.id]!.saving"
            :aria-labelledby="`promotions-${mailbox.id}-label`"
            class="w-full sm:w-64"
            @update:model-value="value => save(mailbox.id, value as PromotionModeValue)"
          />
        </span>
      </div>
      <template v-if="states[mailbox.id]?.status === 'ready'">
        <p class="mt-2 text-sm text-muted">{{ t(MODE_HELP[states[mailbox.id]!.mode]) }}</p>
        <p v-if="!canManagePromotions(mailbox.permission)" class="mt-1 text-sm text-muted">{{ t('settings.promotions.readOnlyNote') }}</p>
      </template>
      <p v-if="states[mailbox.id]?.saving" role="status" class="mt-2 text-sm text-muted">{{ t('settings.promotions.saving') }}</p>
      <p v-if="states[mailbox.id]?.error" role="alert" class="mt-2 text-sm text-error">{{ states[mailbox.id]!.error }}</p>
      <div aria-live="polite">
        <p v-if="progressText(mailbox)" class="mt-2 text-sm text-toned">
          {{ progressText(mailbox) }}
        </p>
      </div>
      <div v-if="failureText(mailbox)" role="alert" class="mt-2 flex flex-wrap items-center gap-3 text-sm text-error">
        <span>{{ failureText(mailbox) }}</span>
        <UButton
          v-if="canManagePromotions(mailbox.permission)"
          color="neutral"
          variant="outline"
          size="sm"
          :disabled="states[mailbox.id]?.saving"
          :label="t('settings.promotions.tryAgain')"
          @click="save(mailbox.id, states[mailbox.id]!.mode)"
        />
      </div>
    </div>
  </div>
</template>

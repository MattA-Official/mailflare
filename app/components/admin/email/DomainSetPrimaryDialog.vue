<script setup lang="ts">
// Confirms a primary domain change, and asks whether the login email should follow it.
// Ported from legacy/src/app/(admin)/domains/SetPrimaryDialog.tsx.
import type { SetPrimaryOffer } from '~/types/admin/email/domains'

const props = defineProps<{ offer: SetPrimaryOffer | null, busy: boolean }>()
const emit = defineEmits<{ close: [], confirm: [changeLoginEmail: boolean] }>()
const { t } = useLanguage()

const BLOCKED_KEYS = {
  taken: 'domains.loginEmailTaken',
  not_ready: 'domains.loginEmailNotReady',
  no_mailbox: 'domains.loginEmailMissing',
} as const

const domain = computed(() => props.offer?.domain.hostname ?? '')
const loginEmail = computed(() => props.offer?.loginEmail ?? null)
// False only when the login email is already on this domain, so there is nothing to change or skip.
const loginStays = computed(() => !!(loginEmail.value || props.offer?.blocked))
</script>

<template>
  <UModal
    :open="!!offer"
    :title="t('domains.setPrimary')"
    :description="loginEmail ? t('domains.loginEmailConfirm', { domain, current: loginEmail.current }) : t('domains.setPrimaryConfirm', { domain })"
    :dismissible="!busy"
    @update:open="(open: boolean) => { if (!open) emit('close') }"
  >
    <template #body>
      <div class="space-y-4">
        <div v-if="loginEmail" class="rounded-lg bg-elevated/60 px-4 py-3">
          <p class="text-xs text-muted">
            {{ t('domains.loginEmailNew') }}
          </p>
          <p class="mt-1 break-all text-base font-semibold text-highlighted">
            {{ loginEmail.next }}
          </p>
        </div>
        <p v-if="loginEmail?.renamesMailbox" class="text-sm text-muted">
          {{ t('domains.loginEmailRename', { current: loginEmail.current, next: loginEmail.next }) }}
        </p>
        <p v-if="offer?.blocked" class="text-sm text-muted">
          {{ t(BLOCKED_KEYS[offer.blocked.reason], { current: offer.blocked.current, next: offer.blocked.next }) }}
        </p>
        <div class="flex flex-wrap justify-end gap-2">
          <UButton color="neutral" variant="ghost" :disabled="busy" :label="t('common.cancel')" @click="emit('close')" />
          <template v-if="loginStays">
            <UButton color="neutral" variant="outline" :disabled="busy" :label="t('domains.loginEmailKeep')" @click="emit('confirm', false)" />
            <!-- Disabled when the login email cannot move to this domain. -->
            <UButton :disabled="busy || !loginEmail" :label="t('domains.loginEmailChange')" @click="emit('confirm', true)" />
          </template>
          <UButton v-else :disabled="busy" :label="t('domains.setPrimary')" @click="emit('confirm', false)" />
        </div>
      </div>
    </template>
  </UModal>
</template>

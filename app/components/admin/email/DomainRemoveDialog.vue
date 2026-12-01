<script setup lang="ts">
// Asks what happens to each mailbox, then schedules the domain's removal. Mounted only while open.
// Ported from legacy/src/app/(admin)/domains/RemoveDomainDialog.tsx and remove-domain-utils.ts.
import type { DomainDeletionMailbox, DomainDeletionPreview, MailboxRemovalChoice } from '#lib/domains/deletion-types'
import { DOMAIN_DELETION_DELAY_DAYS } from '#lib/domains/deletion-utils'
import type { Domain } from '~/types/admin/email/domains'
import { errorMessage } from '~/utils/admin/email/domains'

const props = defineProps<{ domain: Domain, busy: boolean }>()
const emit = defineEmits<{ close: [], confirm: [mailboxes: Record<string, MailboxRemovalChoice>] }>()
const { t } = useLanguage()

const preview = ref<DomainDeletionPreview | null>(null)
const loadError = ref<string | null>(null)
const picked = ref<Record<string, string>>({})
const typed = ref('')

onMounted(async () => {
  try {
    preview.value = await api<DomainDeletionPreview>(`/api/domains/${props.domain.id}/deletion`)
  } catch (error) {
    loadError.value = errorMessage(error, t('domains.removeFailed'))
  }
})

const mailboxes = computed(() => preview.value?.mailboxes ?? [])
// A select value: a target domain id, "delete", or empty. Deleting is never preselected.
const valueOf = (mailbox: DomainDeletionMailbox) => picked.value[mailbox.id] ?? mailbox.targets[0]?.id ?? ''
const complete = computed(() => !!preview.value && mailboxes.value.every(mailbox => valueOf(mailbox) !== ''))
const confirmed = computed(() => typed.value.trim().toLowerCase() === props.domain.hostname.toLowerCase())

function options(mailbox: DomainDeletionMailbox) {
  return [
    ...mailbox.targets.map(target => ({ label: t('domains.removeMoveTo', { host: target.hostname }), value: target.id })),
    ...(mailbox.isPrimaryMailbox ? [] : [{ label: t('domains.removeDeleteMailbox'), value: 'delete' }]),
  ]
}

function submit() {
  emit('confirm', Object.fromEntries(mailboxes.value.map((mailbox) => {
    const value = valueOf(mailbox)
    return [mailbox.id, value === 'delete' ? { action: 'delete' as const } : { action: 'move' as const, domainId: value }]
  })))
}
</script>

<template>
  <UModal
    open
    :title="t('domains.removeDomain')"
    :description="t('domains.removeScheduleDescription', { host: domain.hostname, days: DOMAIN_DELETION_DELAY_DAYS })"
    :dismissible="!busy"
    @update:open="(open: boolean) => { if (!open) emit('close') }"
  >
    <template #body>
      <form class="space-y-4" @submit.prevent="submit">
        <p v-if="!preview && !loadError" class="text-sm text-muted">
          {{ t('common.loading') }}
        </p>
        <p v-if="loadError" role="alert" class="text-sm text-error">
          {{ loadError }}
        </p>
        <UFormField v-for="mailbox in mailboxes" :key="mailbox.id" :label="mailbox.address" :name="`remove-${mailbox.id}`" :ui="{ label: 'break-all' }">
          <USelect
            :id="`remove-${mailbox.id}`"
            :model-value="valueOf(mailbox) || undefined"
            :items="options(mailbox)"
            :placeholder="t('domains.removeChoose')"
            class="w-full"
            @update:model-value="(value: string) => { picked = { ...picked, [mailbox.id]: value } }"
          />
          <template #help>
            <span v-if="mailbox.isPrimaryMailbox" class="block">
              {{ t(mailbox.targets.length > 0 ? 'domains.removePrimaryMailbox' : 'domains.removePrimaryBlocked') }}
            </span>
            <span v-if="mailbox.isLoginAddress && valueOf(mailbox) !== ''" class="block">
              {{ t(valueOf(mailbox) === 'delete' ? 'domains.removeLoginDeleted' : 'domains.removeLoginMoves') }}
            </span>
          </template>
        </UFormField>
        <p v-if="preview?.removedAliases.length" class="break-all text-sm text-muted">
          {{ t('domains.removeAliases', { aliases: preview.removedAliases.join(', ') }) }}
        </p>
        <UFormField :label="t('domains.removeTypeHost', { host: domain.hostname })" name="remove-confirm">
          <UInput id="remove-confirm" v-model="typed" autocomplete="off" class="w-full" />
        </UFormField>
        <div class="flex flex-wrap justify-end gap-2">
          <UButton color="neutral" variant="ghost" :disabled="busy" :label="t('common.cancel')" @click="emit('close')" />
          <UButton type="submit" color="error" :loading="busy" :disabled="busy || !complete || !confirmed" :label="t('domains.removeSchedule')" />
        </div>
      </form>
    </template>
  </UModal>
</template>

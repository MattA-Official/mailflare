<script setup lang="ts">
// Domain routing rules: block rules and catch-all fallbacks for one domain.
// Ported from legacy/src/components/settings/domain-routing/domain-routing.tsx. Upstream fell back
// to the selected mailbox's domain when no domain was passed; callers now pass it explicitly
// (/settings/rules passes the selected mailbox's domain).
import type { TableColumn } from '@nuxt/ui'
import type { DomainRule, DomainRuleInput } from '~/types/admin/email/routing'
import type { RuleRow } from '~/types/settings/rules'
import { canManageDomains } from '#lib/auth/admin'
import { errorMessage } from '~/utils/admin/email/domains'
import { MAIL_TYPE_UNSAFE_ACTION } from '#lib/email/mail-type-rule'
import { validationMessage, ACTION_ICONS, describeRule, formatLastMatched, ACTION_LABELS, MATCH_FIELD_LABELS, MATCH_OPERATOR_LABELS, createDomainRule, deleteDomainRule, emptyRuleInput, fetchDomainRules, ruleToInput, updateDomainRule } from '~/utils/admin/email/routing'
import { needsStepUp, useSecurityStatus } from '~/utils/settings/account/security-status'

// `headerless`: the page shows the title and the add button itself and opens the dialog through `createOpen`.
// `embedded`: Settings -> Rules draws the table from the exposed `rows`; only the dialogs render here.
const props = defineProps<{ domain: { id: string, hostname: string }, headerless?: boolean, embedded?: boolean }>()
const createOpen = defineModel<boolean>('createOpen', { default: false })
const { t } = useLanguage()
const toast = useToast()
const user = useCurrentUser()
const canManage = computed(() => !!user.value && canManageDomains(user.value))

const { data, status, refresh } = useAsyncData(
  () => `domain-rules-${props.domain.id}`,
  () => canManage.value ? fetchDomainRules(props.domain.id) : Promise.resolve({ rules: [], mailboxes: [] }),
  { watch: [canManage] },
)
const rules = computed(() => data.value?.rules ?? [])
const mailboxes = computed(() => data.value?.mailboxes ?? [])
// Block rules first, then the fallbacks, in one table as upstream.
const orderedRules = computed(() => [...rules.value.filter(rule => rule.action === 'reject'), ...rules.value.filter(rule => rule.action !== 'reject')])
const ruleName = (rule: DomainRule) => rule.name || describeRule(rule, mailboxes.value, props.domain.hostname, t)
const columns = computed<TableColumn<DomainRule>[]>(() => [
  { id: 'type', header: () => h('span', { class: 'sr-only' }, t('routing.action')), meta: { class: { th: 'w-px', td: 'w-px' } } },
  { id: 'name', header: t('common.name') },
  { id: 'priority', header: t('routing.priority'), cell: ({ row }) => row.original.priority, meta: { class: { td: 'text-muted' } } },
  { id: 'activity', header: t('common.activity'), cell: ({ row }) => t('routing.activity', { count: row.original.matchCount, last: formatLastMatched(row.original.lastMatchedAt, t) }), meta: { class: { td: 'text-muted' } } },
  { id: 'actions', header: () => h('span', { class: 'sr-only' }, t('common.actions')), meta: { class: { td: 'w-px whitespace-nowrap text-right' } } },
])

const dialogOpen = ref(false)
const editing = ref<DomainRule | null>(null)
const form = ref<DomainRuleInput>(emptyRuleInput(''))
const formError = ref<string | null>(null)
const saving = ref(false)
const confirmingForward = ref(false)
const { status: securityStatus } = useSecurityStatus()

const isMailType = computed(() => form.value.matchField === 'mail_type')
// Reject would lose mail, so it is not offered for the newsletter condition.
const actionItems = computed(() => Object.entries(ACTION_LABELS).filter(([value]) => !(isMailType.value && value === 'reject')).map(([value, label]) => ({ value, label: t(label) })))
// "Newsletter or promotional mail" is a yes/no condition: no text to enter.
watch(() => form.value.matchField, (field, previous) => {
  if (field === 'mail_type') {
    form.value.matchOperator = 'contains'
    form.value.matchValue = 'bulk'
    if (form.value.action === 'reject') form.value.action = 'store'
  } else if (previous === 'mail_type' && form.value.matchValue === 'bulk') {
    form.value.matchValue = ''
  }
})
// Forwarding newsletters must keep a copy, or a misjudged message is lost.
watchEffect(() => {
  if (isMailType.value && form.value.action === 'forward') form.value.keepCopy = true
})
const fieldItems = computed(() => Object.entries(MATCH_FIELD_LABELS).map(([value, label]) => ({ value, label: t(label) })))
const operatorItems = computed(() => Object.entries(MATCH_OPERATOR_LABELS).map(([value, label]) => ({ value, label: t(label) })))
const mailboxItems = computed(() => mailboxes.value.map(mailbox => ({ value: mailbox.id, label: `${mailbox.localPart}@${props.domain.hostname}${mailbox.disabled ? t('routing.disabledSuffix') : ''}` })))

function openCreate() {
  editing.value = null
  formError.value = null
  form.value = emptyRuleInput(props.domain.id)
  dialogOpen.value = true
}

watch(createOpen, (open) => {
  if (!open) return
  createOpen.value = false
  openCreate()
})

function openEdit(rule: DomainRule) {
  editing.value = rule
  formError.value = null
  form.value = ruleToInput(rule)
  dialogOpen.value = true
}

async function save(stepUpToken?: string) {
  saving.value = true
  formError.value = null
  try {
    const payload: DomainRuleInput = { ...form.value, domainId: props.domain.id, keepCopy: form.value.keepCopy || isMailType.value, ...(stepUpToken ? { stepUpToken } : {}) }
    if (editing.value) await updateDomainRule(editing.value.id, payload)
    else await createDomainRule(payload)
    confirmingForward.value = false
    dialogOpen.value = false
    editing.value = null
    await refresh()
  } catch (error) {
    // A forward to an outside address asks the user to confirm it is them, then retries.
    if (needsStepUp(error)) confirmingForward.value = true
    else formError.value = validationMessage(error) ?? errorMessage(error, t('routing.requestFailed'))
  } finally {
    saving.value = false
  }
}

async function run(action: () => Promise<unknown>) {
  try {
    await action()
  } catch (error) {
    toast.add({ title: errorMessage(error, t('routing.requestFailed')), color: 'error' })
  }
  await refresh()
}
const remove = (id: string) => run(() => deleteDomainRule(id))
// Switching an outside forward back on needs the same proof as creating it.
const togglingRule = ref<DomainRule | null>(null)
async function toggle(rule: DomainRule, stepUpToken?: string) {
  try {
    await updateDomainRule(rule.id, { ...ruleToInput(rule), enabled: !rule.enabled, ...(stepUpToken ? { stepUpToken } : {}) })
    togglingRule.value = null
  } catch (error) {
    if (needsStepUp(error)) togglingRule.value = rule
    else toast.add({ title: errorMessage(error, t('routing.requestFailed')), color: 'error' })
  }
  await refresh()
}
// Settings -> Rules: block rules, then catch-all and forwarding, run as mail arrives.
const rows = computed<RuleRow[]>(() => canManage.value
  ? orderedRules.value.map((rule) => {
      const description = describeRule(rule, mailboxes.value, props.domain.hostname, t)
      return {
        key: `domain:${rule.id}`,
        icon: ACTION_ICONS[rule.action],
        name: rule.name || description,
        detail: [rule.name ? description : '', t('routing.activity', { count: rule.matchCount, last: formatLastMatched(rule.lastMatchedAt, t) })].filter(Boolean).join(' · '),
        when: t('rules.whenArrival'),
        action: t(ACTION_LABELS[rule.action]),
        disabled: !rule.enabled,
        enabled: rule.enabled,
        onToggle: () => void toggle(rule),
        onEdit: () => openEdit(rule),
        onDelete: () => void remove(rule.id),
      }
    })
  : [])
const loading = computed(() => canManage.value && status.value === 'pending' && !data.value)
defineExpose({ rows, loading, canManage, openCreate })

const toggleOpen = computed({
  get: () => !!togglingRule.value,
  set: (open: boolean) => {
    if (!open) togglingRule.value = null
  },
})
</script>

<template>
  <div v-if="canManage" class="space-y-6">
    <div v-if="!headerless && !embedded" class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div class="flex items-center gap-2">
          <h2 class="text-xl font-semibold text-highlighted">
            {{ t('routing.title') }}
          </h2>
          <UTooltip :text="t('routing.about')">
            <UButton icon="i-lucide-info" color="neutral" variant="link" size="xs" :aria-label="t('routing.aboutLabel')" />
          </UTooltip>
        </div>
        <p class="mt-1 text-sm text-muted">
          {{ t('routing.rulesFor', { host: domain.hostname }) }}
        </p>
      </div>
      <UButton icon="i-lucide-plus" :label="t('routing.addRoute')" @click="openCreate" />
    </div>

    <template v-if="embedded" />
    <USkeleton v-else-if="status === 'pending' && !data" class="h-12 w-full rounded-lg" />
    <UTable v-else :data="orderedRules" :columns="columns" :caption="t('routingAdmin.title')" :empty="t('routing.noRules')" :ui="{ tr: 'group', td: 'text-default' }">
      <template #type-cell="{ row }">
        <UTooltip :text="t(ACTION_LABELS[row.original.action])">
          <UIcon :name="ACTION_ICONS[row.original.action]" class="size-4 text-muted" role="img" tabindex="0" :aria-label="t(ACTION_LABELS[row.original.action])" />
        </UTooltip>
      </template>
      <template #name-cell="{ row }">
        <span class="flex flex-wrap items-center gap-2 font-medium text-highlighted">
          {{ ruleName(row.original) }}
          <UBadge v-if="!row.original.enabled" color="neutral" variant="soft" :label="t('routing.disabled')" />
        </span>
        <span v-if="row.original.name" class="block text-xs text-muted">{{ describeRule(row.original, mailboxes, domain.hostname, t) }}</span>
      </template>
      <template #actions-cell="{ row }">
        <span class="inline-flex items-center gap-3">
          <!-- Hidden until the row is hovered or focused; always shown on touch screens. -->
          <span class="inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100">
            <UTooltip :text="t('routing.editRule')">
              <UButton icon="i-lucide-pencil" color="neutral" variant="ghost" size="sm" :aria-label="`${t('routing.editRule')}: ${ruleName(row.original)}`" @click="openEdit(row.original)" />
            </UTooltip>
            <UTooltip :text="t('rules.delete')">
              <UButton icon="i-lucide-trash-2" color="neutral" variant="ghost" size="sm" :aria-label="`${t('rules.delete')}: ${ruleName(row.original)}`" @click="remove(row.original.id)" />
            </UTooltip>
          </span>
          <USwitch size="sm" :model-value="row.original.enabled" :aria-label="`${t('routing.enableRule')}: ${ruleName(row.original)}`" @update:model-value="toggle(row.original)" />
        </span>
      </template>
    </UTable>

    <UModal v-model:open="dialogOpen" :title="editing ? t('routing.editRule') : t('routing.addRule')" :description="t('routing.dialogDescription')" :ui="{ content: 'sm:max-w-xl' }">
      <template #body>
        <form class="space-y-4" @submit.prevent="save()">
          <div class="grid grid-cols-1 items-end gap-4 sm:grid-cols-2">
            <UFormField :label="t('common.name')">
              <UInput v-model="form.name" :placeholder="t('routing.optionalLabel')" />
            </UFormField>
            <UFormField :label="t('routing.action')">
              <USelect v-model="form.action" :items="actionItems" />
            </UFormField>
          </div>
          <div class="grid grid-cols-1 items-end gap-4 sm:grid-cols-2">
            <UFormField :label="t('routing.matchOn')">
              <USelect v-model="form.matchField" :items="fieldItems" />
            </UFormField>
            <UFormField v-if="!isMailType" :label="t('routing.condition')">
              <USelect v-model="form.matchOperator" :items="operatorItems" />
            </UFormField>
          </div>
          <div class="grid grid-cols-1 items-end gap-4 sm:grid-cols-2">
            <p v-if="isMailType" class="text-xs leading-5 text-muted">
              {{ t('rules.mailTypeHint') }}
            </p>
            <UFormField v-else :label="t('routing.matchValue')">
              <template #hint>
                <UTooltip :text="t('routing.matchAllHint')">
                  <UIcon name="i-lucide-info" class="size-4 text-muted" />
                </UTooltip>
              </template>
              <UInput v-model="form.matchValue" required :placeholder="t('routing.matchAllPlaceholder')" />
            </UFormField>
            <UFormField :label="t('routing.priority')">
              <template #hint>
                <UTooltip :text="t('routing.priorityHint')">
                  <UIcon name="i-lucide-info" class="size-4 text-muted" />
                </UTooltip>
              </template>
              <UInputNumber v-model="form.priority" :min="0" :max="1000" />
            </UFormField>
          </div>

          <div v-if="form.action !== 'reject'" class="grid grid-cols-1 items-end gap-4" :class="{ 'sm:grid-cols-2': form.action === 'forward' }">
            <UFormField :label="form.action === 'forward' ? t('routing.keptCopyMailbox') : t('routing.destinationMailbox')">
              <USelect
                :model-value="form.mailboxId ?? undefined"
                :items="mailboxItems"
                :placeholder="t('routing.selectMailbox')"
                @update:model-value="value => form.mailboxId = (value as string) || null"
              />
            </UFormField>
            <UFormField v-if="form.action === 'forward'" :label="t('routing.forwardTo')">
              <UInput :model-value="form.forwardTo ?? ''" type="email" required @update:model-value="value => form.forwardTo = String(value)" />
            </UFormField>
          </div>

          <div v-if="form.action === 'forward'" class="flex items-center justify-between rounded-lg border border-default px-3 py-2">
            <div class="flex items-center gap-2">
              <p class="text-sm font-medium">
                {{ t('routing.keepCopy') }}
              </p>
              <UTooltip :text="t('routing.keepCopyHint')">
                <UIcon name="i-lucide-info" class="size-4 text-muted" />
              </UTooltip>
            </div>
            <USwitch v-model="form.keepCopy" :disabled="isMailType" :aria-label="t('routing.keepCopy')" />
          </div>

          <UFormField v-if="form.action === 'reject'" :label="t('routing.rejectReason')">
            <UInput :model-value="form.rejectReason ?? ''" :placeholder="t('routing.rejectPlaceholder')" @update:model-value="value => form.rejectReason = String(value)" />
          </UFormField>

          <UAlert v-if="formError" role="alert" color="error" variant="subtle" :title="formError === MAIL_TYPE_UNSAFE_ACTION ? t('rules.mailTypeUnsafeAction') : formError" />

          <div class="flex justify-end gap-2 border-t border-default pt-4">
            <UButton color="neutral" variant="outline" :label="t('common.cancel')" @click="dialogOpen = false" />
            <UButton type="submit" :loading="saving" :label="editing ? t('rules.saveChanges') : t('rules.create')" />
          </div>
        </form>
      </template>
    </UModal>
    <SettingsAccountStepUpDialog
      v-model:open="confirmingForward"
      :has-password="securityStatus?.passwordSet ?? true"
      :has-passkey="(securityStatus?.passkeys.length ?? 0) > 0"
      :require-second-factor="securityStatus?.requireSecondFactor ?? false"
      :totp-enabled="securityStatus?.totpEnabled ?? false"
      action="routing.forward"
      :on-authorized="save"
    />
    <SettingsAccountStepUpDialog
      v-model:open="toggleOpen"
      :has-password="securityStatus?.passwordSet ?? true"
      :has-passkey="(securityStatus?.passkeys.length ?? 0) > 0"
      :require-second-factor="securityStatus?.requireSecondFactor ?? false"
      :totp-enabled="securityStatus?.totpEnabled ?? false"
      action="routing.forward"
      :on-authorized="token => togglingRule && toggle(togglingRule, token)"
    />
  </div>
</template>

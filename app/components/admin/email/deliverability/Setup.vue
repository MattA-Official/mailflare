<script setup lang="ts">
// The setup checklist: SPF, DKIM and DMARC records, and recording bounces. Ported from upstream's SetupSection.tsx.
import type { DeliverabilitySettings, DmarcOverview, DnsAudit, DnsRecordName } from '~/types/admin/email/deliverability'
import { apiErrorMessage } from '~/utils/auth-client'
import { fetchDnsAudit, fetchOverview, saveMode, setupDnsRecord } from '~/utils/admin/email/deliverability'

const props = defineProps<{ domainId: string }>()
const settings = defineModel<DeliverabilitySettings | null>('settings', { required: true })
const { t } = useLanguage()

type Step = { id: string, label: string, state: 'ok' | 'missing' | 'unknown', fix?: () => void }
const RECORDS: DnsRecordName[] = ['spf', 'dkim', 'dmarc']

const audit = ref<DnsAudit | null>(null)
const overview = ref<DmarcOverview | null>(null)
const loaded = ref(false)
const busy = ref(false)
const dialog = ref(false)
const error = ref<string | null>(null)

async function load() {
  const [dns, dmarc] = await Promise.allSettled([fetchDnsAudit(props.domainId), fetchOverview(props.domainId)])
  if (dns.status === 'fulfilled') audit.value = dns.value
  else error.value = t('deliverability.simple.setup.failed')
  if (dmarc.status === 'fulfilled') overview.value = dmarc.value
  loaded.value = true
}
onMounted(load)

async function run(action: () => Promise<void>) {
  busy.value = true
  error.value = null
  try {
    await action()
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('deliverability.simple.setup.fixFailed'))
  } finally {
    busy.value = false
  }
}

function fix(record: DnsRecordName) {
  // The DMARC record also turns reports on, and shows the change before making it.
  if (record === 'dmarc' && overview.value && !overview.value.enabled) {
    dialog.value = true
    return
  }
  void run(async () => {
    audit.value = await setupDnsRecord(props.domainId, record)
  })
}

const steps = computed<Step[]>(() => {
  const list: Step[] = RECORDS.map((record) => {
    const state = audit.value?.[record].status ?? 'unknown'
    return { id: record, label: t(`deliverability.simple.setup.${record}`), state, fix: state === 'missing' ? () => fix(record) : undefined }
  })
  const current = settings.value
  if (current) {
    const on = current.suppressionMode !== 'off'
    list.push({
      id: 'tracking',
      label: t('deliverability.simple.setup.tracking'),
      state: on ? 'ok' : 'missing',
      fix: !on && current.canEdit
        ? () => void run(async () => {
            settings.value = await saveMode('record')
          })
        : undefined,
    })
  }
  return list
})

const warnings = computed(() => overview.value?.alerts.length ?? 0)

function done() {
  dialog.value = false
  void load()
}
</script>

<template>
  <USkeleton v-if="!loaded" class="h-48 w-full rounded-lg" />
  <UCard v-else>
    <h2 class="text-base font-semibold text-highlighted">
      {{ t('deliverability.simple.setup.title') }}
    </h2>
    <p v-if="warnings > 0" class="mt-1 text-sm text-warning">
      {{ t('deliverability.simple.health.warnings', { count: warnings }) }}
    </p>
    <UAlert v-if="error" class="mt-3" role="alert" color="error" variant="subtle" :title="error" />
    <ul class="mt-2 divide-y divide-default">
      <li v-for="step in steps" :key="step.id" class="flex items-center gap-3 py-2 text-sm">
        <UIcon
          :name="step.state === 'ok' ? 'i-lucide-circle-check' : 'i-lucide-triangle-alert'"
          class="size-5 shrink-0"
          :class="step.state === 'ok' ? 'text-success' : 'text-warning'"
          role="img"
          :aria-label="t(`deliverability.simple.setup.state.${step.state}`)"
        />
        <span class="min-w-0 flex-1">{{ step.label }}</span>
        <UButton
          v-if="step.fix"
          color="neutral"
          variant="outline"
          size="sm"
          :disabled="busy"
          :label="t('deliverability.simple.setup.fix')"
          :aria-label="`${t('deliverability.simple.setup.fix')} ${step.label}`"
          @click="step.fix"
        />
      </li>
    </ul>
  </UCard>
  <AdminEmailDeliverabilityDmarcPreviewModal v-if="dialog" :domain-id="domainId" enable @close="dialog = false" @done="done" />
</template>

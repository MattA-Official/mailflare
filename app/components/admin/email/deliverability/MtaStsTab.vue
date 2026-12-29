<script setup lang="ts">
// MTA-STS: publish a policy in testing, enforce it, check the hosted policy, turn it off.
// Ported from upstream's MtaStsTab.tsx.
import type { MtaStsBody, MtaStsOverview } from '~/types/admin/email/deliverability'
import { MAX_AGE_OPTIONS, mtaStsErrorKey, mxDiffers, policyMatches, retiringDays } from '~/utils/admin/email/deliverability-mta-sts'
import { errorCode, fetchMtaSts, formatEventDate, postMtaStsVerified, putMtaSts } from '~/utils/admin/email/deliverability'

type Check = 'idle' | 'checking' | 'ok' | 'mismatch' | 'failed'

const props = defineProps<{ domainId: string }>()
const { t } = useLanguage()

const data = ref<MtaStsOverview | null>(null)
const error = ref<string | null>(null)
const busy = ref(false)
const maxAge = ref<number | null>(null)
const dialog = ref<'enforce' | 'off' | null>(null)
const dialogError = ref<string | null>(null)
const check = ref<Check>('idle')
const txt = ref<{ name: string, content: string } | null>(null)

const describe = (cause: unknown, fallback: string) => {
  const key = mtaStsErrorKey(errorCode(cause))
  return key ? t(key) : fallback
}

async function load() {
  try {
    data.value = await fetchMtaSts(props.domainId)
  } catch (cause) {
    error.value = describe(cause, t('mtasts.loadFailed'))
  }
}
onMounted(load)

async function change(body: MtaStsBody) {
  busy.value = true
  error.value = null
  dialogError.value = null
  try {
    const { state } = await putMtaSts(props.domainId, body)
    txt.value = state.txt?.manual ? { name: state.txt.name, content: state.txt.content } : null
    dialog.value = null
    check.value = 'idle'
    await load()
  } catch (cause) {
    const message = describe(cause, t('mtasts.error.generic'))
    if (dialog.value) dialogError.value = message
    else error.value = message
  } finally {
    busy.value = false
  }
}

async function verify() {
  const current = data.value
  if (!current?.policy) return
  check.value = 'checking'
  try {
    // A redirect is not a valid answer for MTA-STS, so the browser must not follow one.
    const response = await fetch(current.policyUrl, { cache: 'no-store', redirect: 'error' })
    if (!response.ok || !policyMatches(current.policy, await response.text())) {
      check.value = 'mismatch'
      return
    }
    await postMtaStsVerified(props.domainId)
    check.value = 'ok'
    await load()
  } catch {
    check.value = 'failed'
  }
}

function openDialog(kind: 'enforce' | 'off') {
  dialogError.value = null
  dialog.value = kind
}

function confirmDialog(acknowledged: boolean) {
  const current = data.value
  if (!current) return
  void change(dialog.value === 'enforce' ? { mode: 'enforce', maxAge: current.maxAge, acknowledgeRisk: acknowledged } : { mode: 'none' })
}

const status = computed(() => data.value?.status)
const chosenAge = computed(() => maxAge.value ?? data.value?.maxAge ?? 604_800)
const ageItems = computed(() => [...new Set<number>([...MAX_AGE_OPTIONS, chosenAge.value])].sort((a, b) => a - b).map(option => ({
  value: option,
  label: (MAX_AGE_OPTIONS as readonly number[]).includes(option) ? t(`mtasts.maxAge.${option}` as 'mtasts.maxAge.86400') : `${option} s`,
})))
const statusLabel = computed(() => {
  const current = data.value
  if (!current) return ''
  if (current.status === 'retiring' && current.retireAfter) return t('mtasts.status.retiring', { date: formatEventDate(current.retireAfter) })
  return t(`mtasts.status.${current.status === 'retiring' ? 'off' : current.status}`)
})
const dnsLabel = computed(() => {
  const dns = data.value?.dns
  if (!dns || 'error' in dns) return t('mtasts.dns.unknown')
  return dns.matches ? t('mtasts.dns.matches') : t('mtasts.dns.stale')
})
const liveMx = computed(() => {
  const drift = data.value?.mxDrift
  return drift && 'differs' in drift ? drift.liveMx : null
})
</script>

<template>
  <div class="space-y-6">
    <p class="text-sm text-muted">
      {{ t('mtasts.description') }}
    </p>
    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />
    <p v-if="!data && !error" role="status" class="text-sm text-muted">
      {{ t('deliverability.loading') }}
    </p>
    <template v-if="data">
      <UCard :ui="{ body: 'space-y-4' }">
        <p class="text-sm font-semibold text-highlighted">
          {{ statusLabel }}
        </p>
        <dl class="grid gap-3 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-6">
          <dt class="text-muted">
            {{ t('mtasts.host') }}
          </dt>
          <dd class="break-all font-mono text-xs">
            {{ data.host }}
          </dd>
          <template v-if="data.policyId">
            <dt class="text-muted">
              {{ t('mtasts.policyId') }}
            </dt>
            <dd class="font-mono text-xs">
              {{ data.policyId }}
            </dd>
          </template>
          <template v-if="data.mx.length">
            <dt class="text-muted">
              {{ t('mtasts.mx') }}
            </dt>
            <dd class="break-all font-mono text-xs">
              {{ data.mx.join(', ') }}
            </dd>
          </template>
          <template v-if="data.policyId">
            <dt class="text-muted">
              {{ t('mtasts.dns.label') }}
            </dt>
            <dd>{{ dnsLabel }}</dd>
            <dt class="text-muted">
              {{ t('mtasts.verify.label') }}
            </dt>
            <dd>{{ data.verifiedAt ? t('mtasts.verified', { date: formatEventDate(data.verifiedAt) }) : t('mtasts.notVerified') }}</dd>
          </template>
        </dl>
        <p v-if="data.unverifiedMx.length && status !== 'off'" role="status" class="text-sm text-warning">
          {{ t('mtasts.unverifiedMx', { hosts: data.unverifiedMx.join(', ') }) }}
        </p>
        <UAlert v-if="mxDiffers(data) && liveMx" role="alert" color="error" variant="subtle" :title="t('mtasts.mxDrift', { live: liveMx.join(', ') || '-', policy: data.mx.join(', ') })" />
        <p v-if="status === 'retiring' && data.manualZone && data.retireAfter" role="status" class="break-all rounded-md bg-elevated p-3 text-xs">
          {{ t('mtasts.retiring.manual', { date: formatEventDate(data.retireAfter), name: `_${data.host}` }) }}
        </p>
        <p v-if="txt" role="status" class="break-all rounded-md bg-elevated p-3 text-xs">
          {{ t('mtasts.manual', { name: txt.name, value: txt.content }) }}
        </p>
        <UFormField v-if="status === 'off' || status === 'retiring' || status === 'testing'" :label="t('mtasts.maxAge')">
          <USelect :model-value="chosenAge" :items="ageItems" class="sm:w-48" @update:model-value="(value: number) => (maxAge = value)" />
        </UFormField>
        <div class="flex flex-wrap gap-2">
          <UButton v-if="status === 'off' || status === 'retiring'" size="sm" :disabled="busy" :label="t('mtasts.publish')" @click="change({ mode: 'testing', maxAge: chosenAge })" />
          <template v-if="status === 'testing'">
            <UButton color="neutral" variant="outline" size="sm" :disabled="busy" :label="t('mtasts.refresh')" @click="change({ mode: 'testing', maxAge: chosenAge })" />
            <UButton size="sm" :disabled="busy" :label="t('mtasts.enforce')" @click="openDialog('enforce')" />
          </template>
          <UButton v-if="status === 'enforce'" color="neutral" variant="outline" size="sm" :disabled="busy" :label="t('mtasts.backToTesting')" @click="change({ mode: 'testing', maxAge: data.maxAge })" />
          <UButton v-if="status === 'testing' || status === 'enforce'" color="neutral" variant="outline" size="sm" :disabled="busy" :label="t('mtasts.turnOff')" @click="openDialog('off')" />
          <UButton v-if="status !== 'off'" color="neutral" variant="outline" size="sm" :disabled="busy" :loading="check === 'checking'" :label="t('mtasts.verify')" @click="verify" />
        </div>
        <p v-if="check !== 'idle' && check !== 'checking'" role="status" class="text-sm" :class="check === 'ok' ? 'text-success' : 'text-error'">
          {{ t(`mtasts.verify.${check}`) }}
        </p>
      </UCard>
      <UCard>
        <h3 class="text-sm font-semibold text-highlighted">
          {{ t('mtasts.hostHelp.title') }}
        </h3>
        <p class="mt-2 text-sm text-toned">
          {{ t('mtasts.hostHelp.body', { url: data.policyUrl, host: data.host }) }}
        </p>
      </UCard>
    </template>
    <AdminEmailDeliverabilityMtaStsModal
      v-if="dialog && data"
      :kind="dialog"
      :days="retiringDays(data.maxAge)"
      :busy="busy"
      :error="dialogError"
      @close="dialog = null"
      @confirm="confirmDialog"
    />
  </div>
</template>

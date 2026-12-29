<script setup lang="ts">
// Shows the `_dmarc` change before it is made: the server answers a preview until the admin confirms.
// Ported from upstream's DmarcRecordPreviewDialog.tsx.
import type { DmarcPlan } from '~/types/admin/email/deliverability'
import { errorKey } from '~/utils/admin/email/deliverability-dmarc'
import { errorCode, putReports } from '~/utils/admin/email/deliverability'

const props = defineProps<{ domainId: string, enable: boolean }>()
const emit = defineEmits<{ close: [], done: [] }>()
const { t } = useLanguage()

const plan = ref<DmarcPlan | null>(null)
const error = ref<string | null>(null)
const busy = ref(false)
const open = computed({
  get: () => true,
  set: (value: boolean) => {
    if (!value && !busy.value) emit('close')
  },
})

const describe = (cause: unknown) => {
  const key = errorKey(errorCode(cause))
  return key ? t(key) : t('dmarc.error.generic')
}

onMounted(async () => {
  try {
    const result = await putReports(props.domainId, { enabled: props.enable })
    if (result.kind === 'preview') plan.value = result.plan
  } catch (cause) {
    error.value = describe(cause)
  }
})

async function confirm() {
  if (!plan.value) return
  busy.value = true
  error.value = null
  try {
    // Confirm applies exactly what was shown; the server refuses if `_dmarc` changed in the meantime.
    await putReports(props.domainId, { enabled: props.enable, confirm: true, previewed: { before: plan.value.before, after: plan.value.after } })
    emit('done')
  } catch (cause) {
    error.value = describe(cause)
    busy.value = false
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t(enable ? 'dmarc.turnOn' : 'dmarc.turnOff')"
    :description="t(enable ? 'dmarc.preview.on.intro' : 'dmarc.preview.off.intro', { address: plan?.address ?? 'mailflare-reports' })"
    :dismissible="!busy"
  >
    <template #body>
      <div v-if="plan" class="space-y-4 text-sm">
        <div>
          <p class="font-semibold text-highlighted">
            {{ t('dmarc.preview.before') }}
          </p>
          <pre class="mt-1 whitespace-pre-wrap break-all rounded-md bg-elevated p-3 text-xs">{{ plan.before ?? t('dmarc.preview.none') }}</pre>
        </div>
        <div>
          <p class="font-semibold text-highlighted">
            {{ t('dmarc.preview.after') }}
          </p>
          <pre class="mt-1 whitespace-pre-wrap break-all rounded-md bg-elevated p-3 text-xs">{{ plan.after ?? t('dmarc.preview.none') }}</pre>
        </div>
        <p v-if="!plan.changed" class="text-muted">
          {{ t('dmarc.preview.unchanged') }}
        </p>
        <p v-else-if="plan.manual" class="text-muted">
          {{ t('dmarc.preview.manual') }}
        </p>
      </div>
      <p v-else-if="!error" role="status" class="text-sm text-muted">
        {{ t('deliverability.loading') }}
      </p>
      <UAlert v-if="error" class="mt-3" role="alert" color="error" variant="subtle" :title="error" />
    </template>
    <template #footer>
      <UButton color="neutral" variant="outline" :disabled="busy" :label="t('dmarc.preview.cancel')" @click="emit('close')" />
      <UButton :disabled="!plan" :loading="busy" :label="t(enable ? 'dmarc.preview.confirmOn' : 'dmarc.preview.confirmOff')" @click="confirm" />
    </template>
  </UModal>
</template>

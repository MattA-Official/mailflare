<script setup lang="ts">
// Email Routing's status beside the Receiving label, with a setup that also deals with conflicting MX records.
// Ported from upstream's src/app/(admin)/domains/CloudflareReceivingConfig.tsx.
import { errorMessage, runReceivingSetup } from '~/utils/admin/email/domains'
import { useAdminConfirm } from '~/utils/admin/email/confirm'

const props = defineProps<{ domainId: string, routingOk: boolean, routingLabel: string, manual: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const { t } = useLanguage()
const { confirmMxReplacement } = useAdminConfirm()
const busy = ref(false)
const error = ref('')

async function setup() {
  busy.value = true
  error.value = ''
  try {
    if (await runReceivingSetup(props.domainId, confirmMxReplacement)) emit('changed')
  } catch (err) {
    error.value = errorMessage(err, t('domains.setupFailed'))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <span>{{ routingLabel }}</span>
  <UButton v-if="!routingOk && !manual" size="sm" color="neutral" variant="outline" :loading="busy" :label="busy ? t('domains.settingUp') : t('domains.setup')" @click="setup" />
  <span v-if="error" role="alert" class="text-error">{{ error }}</span>
</template>

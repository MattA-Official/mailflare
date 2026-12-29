<script setup lang="ts">
// The bounce and complaint list mode. Upstream's panel also connects Resend and Amazon SES feeds;
// the fork sends only through Cloudflare, so bounces come from delivery reports (DSNs) alone.
import type { DeliverabilitySettings, SuppressionMode } from '~/types/admin/email/deliverability'
import { apiErrorMessage } from '~/utils/auth-client'
import { saveMode } from '~/utils/admin/email/deliverability'

const settings = defineModel<DeliverabilitySettings>('settings', { required: true })
const { t } = useLanguage()
const busy = ref(false)
const error = ref<string | null>(null)

const items = computed(() => (['off', 'record', 'enforce'] as const).map(value => ({ value, label: t(`deliverability.mode.${value}`) })))

async function change(mode: SuppressionMode) {
  busy.value = true
  error.value = null
  try {
    settings.value = await saveMode(mode)
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('deliverability.mode.saveFailed'))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UCard :ui="{ body: 'space-y-3' }">
    <UFormField :label="t('deliverability.mode.label')" :help="settings.canEdit ? t('deliverability.feeds.dsn') : t('deliverability.mode.readOnly')">
      <USelect :model-value="settings.suppressionMode" :items="items" :disabled="!settings.canEdit || busy" class="sm:w-96" @update:model-value="(value: SuppressionMode) => change(value)" />
    </UFormField>
    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />
  </UCard>
</template>

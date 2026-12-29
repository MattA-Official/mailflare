<script setup lang="ts">
// The installation's own brands, which the spam checks use to spot faked sender names. Ported from
// upstream app-email src/pages/(admin)/general/brands-section.tsx (it moved here from the spam filter page).
import type { SpamFilterSettingsResponse } from '~/types/admin/email/spam-filter'
import { errorMessage } from '~/utils/admin/email/domains'
import { formatBrandLines, loadSpamFilterSettings, parseBrandLines, saveSpamFilterSettings } from '~/utils/admin/email/spam-filter'

const { t } = useLanguage()
const toast = useToast()

const text = ref('')
const status = ref('')
const saving = ref(false)

const { data: settings, error: loadFailure, pending } = useAsyncData<SpamFilterSettingsResponse | null>('admin-spam-filter-settings', loadSpamFilterSettings)
const loadError = computed(() => loadFailure.value ? errorMessage(loadFailure.value, t('spamFilter.loadFailed')) : '')

// Fill the editor once, when the settings first arrive; saves update it themselves.
watch(settings, (value, previous) => {
  if (value && !previous) text.value = formatBrandLines(value.brands)
}, { immediate: true })

const available = computed(() => Boolean(settings.value?.available))
const parsed = computed(() => parseBrandLines(text.value))

async function save() {
  if (parsed.value.invalidLines.length) return
  saving.value = true
  status.value = ''
  try {
    settings.value = await saveSpamFilterSettings({ brands: parsed.value.brands })
    text.value = formatBrandLines(settings.value.brands)
    toast.add({ title: t('spamFilter.saved'), color: 'success' })
  } catch (error) {
    status.value = errorMessage(error, t('spamFilter.saveFailed'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UCard data-setting-section>
    <template #header>
      <h2 class="font-semibold text-highlighted">
        {{ t('spamFilter.brands') }}
      </h2>
      <p class="mt-1 text-sm text-muted">
        {{ t('spamFilter.brandsHint') }}
      </p>
    </template>
    <form class="space-y-4" @submit.prevent="save">
      <UAlert v-if="loadError" role="alert" color="error" variant="subtle" :title="loadError" />
      <UAlert v-if="settings && !available" role="status" color="warning" variant="subtle" :description="t('spamFilter.needsUpdate')" />
      <USkeleton v-if="pending && !settings" class="h-36 w-full" />
      <UFormField v-else :label="t('spamFilter.brandsLabel')" :help="t('spamFilter.brandsBuiltIn')" :error="parsed.invalidLines.length ? t('spamFilter.brandsInvalid', { lines: parsed.invalidLines.join(', ') }) : undefined">
        <UTextarea v-model="text" :rows="6" :disabled="!available || saving" :placeholder="'PostFinance = postfinance.ch\nSwisscom = swisscom.ch, swisscom.com'" class="font-mono text-sm" />
      </UFormField>
      <UAlert v-if="status" role="alert" color="error" variant="subtle" :title="status" />
      <UButton type="submit" :disabled="!available || saving || parsed.invalidLines.length > 0" :label="saving ? t('common.saving') : t('spamFilter.saveBrands')" />
    </form>
  </UCard>
</template>

<script setup lang="ts">
// SpamLite's admin page: the spam filter's external lookups. Ported from upstream's plugin-email-spamlite
// src/admin/settings.tsx; the brand list is on Email's General screen. The page frame is /admin/plugins/[id].
import type { SpamFilterSettingsResponse } from '~/types/admin/email/spam-filter'
import { errorMessage } from '~/utils/admin/email/domains'
import { ABUSECH_SIGNUP_URL, SPAMHAUS_SIGNUP_URL, loadSpamFilterSettings, saveSpamFilterSettings } from '~/utils/admin/email/spam-filter'

const { t } = useLanguage()

const ageSaving = ref(false)
const ageStatus = ref('')

const { data: settings, error: loadFailure } = useAsyncData<SpamFilterSettingsResponse | null>('admin-spam-filter-settings', loadSpamFilterSettings)
const loadError = computed(() => loadFailure.value ? errorMessage(loadFailure.value, t('spamFilter.loadFailed')) : '')

const editable = computed(() => Boolean(settings.value?.available))

async function toggleDomainAge(checked: boolean) {
  ageSaving.value = true
  ageStatus.value = ''
  try {
    settings.value = await saveSpamFilterSettings({ domainAge: checked })
  } catch (error) {
    ageStatus.value = errorMessage(error, t('spamFilter.saveFailed'))
  } finally {
    ageSaving.value = false
  }
}
</script>

<template>
  <div class="space-y-6">
    <UAlert v-if="loadError" role="alert" color="error" variant="subtle" :title="loadError" />
    <UAlert v-if="settings && !settings.available" role="status" color="warning" variant="subtle" :description="t('spamFilter.needsUpdate')" />

    <UCard>
      <template #header>
        <h2 class="font-semibold text-highlighted">
          {{ t('spamFilter.blocklists') }}
        </h2>
        <p class="mt-1 text-sm text-muted">
          {{ t('spamFilter.blocklistsHint') }}
        </p>
      </template>
      <div class="space-y-6">
        <AdminEmailSpamKeyRow field="spamhausDqsKey" env-name="SPAMHAUS_DQS_KEY" :title="t('spamFilter.spamhaus')" :hint="t('spamFilter.spamhausHint')" :signup-url="SPAMHAUS_SIGNUP_URL" :source="settings?.spamhaus.source ?? null" :disabled="!editable" @saved="value => settings = value" />
        <AdminEmailSpamKeyRow field="abuseChAuthKey" env-name="ABUSECH_AUTH_KEY" :title="t('spamFilter.abusech')" :hint="t('spamFilter.abusechHint')" :signup-url="ABUSECH_SIGNUP_URL" :source="settings?.abusech.source ?? null" :disabled="!editable" @saved="value => settings = value" />
      </div>
    </UCard>

    <UCard>
      <div class="flex items-center justify-between gap-4">
        <div>
          <p class="font-medium text-highlighted">
            {{ t('spamFilter.domainAge') }}
          </p>
          <p class="mt-1 text-sm text-muted">
            {{ t('spamFilter.domainAgeHint') }}
          </p>
          <p v-if="settings?.domainAgeForcedOff" class="mt-1 text-sm text-warning">
            {{ t('spamFilter.domainAgeForcedOff') }}
          </p>
        </div>
        <USwitch
          :model-value="Boolean(settings?.domainAge && !settings.domainAgeForcedOff)"
          :disabled="!editable || ageSaving || settings?.domainAgeForcedOff"
          :aria-label="t('spamFilter.domainAge')"
          @update:model-value="toggleDomainAge"
        />
      </div>
      <UAlert v-if="ageStatus" role="alert" color="error" variant="subtle" :title="ageStatus" class="mt-3" />
    </UCard>

  </div>
</template>

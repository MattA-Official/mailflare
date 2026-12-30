<script setup lang="ts">
// Settings -> Account. Ported from legacy/src/app/(settings)/settings/account/page.tsx and
// components/settings/account-settings.tsx; the signature moved to Inbox, as upstream has it.
import type { AccountSettingsUser } from '~/types/settings/account'
import { loadAccountSettings } from '~/utils/settings/account/account'


const { t } = useLanguage()

const { data: user, error: loadError } = useAsyncData<AccountSettingsUser>('settings-account', loadAccountSettings)
const error = computed(() => loadError.value ? loadError.value.message || t('settings.account.loadFailed') : null)
</script>

<template>
  <AppPage id="settings-account" :title="t('settings.nav.account')">
    <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="error" role="alert" />
    <div v-else-if="!user" class="space-y-6">
      <USkeleton class="h-9 w-40" />
      <USkeleton class="h-72 w-full rounded-lg" />
    </div>
    <div v-else class="space-y-8">
      <SettingsMailSettingsSection :title="t('settings.account.detailsTitle')" :description="t('settings.account.detailsDescription')">
        <SettingsAccountProfileForm :initial-reset-email="user.resetEmail ?? ''" />
      </SettingsMailSettingsSection>
      <DirectoryMyProfileCard />
      <SettingsMailSettingsSection :title="t('settings.account.generalTitle')" :description="t('settings.account.generalDescription')">
        <div>
          <SettingsMailSettingRow :title="t('language.label')">
            <AppLanguageSelect />
          </SettingsMailSettingRow>
          <SettingsAccountTimeZoneForm :user-id="user.id" :initial-time-zone="user.timeZone" />
        </div>
      </SettingsMailSettingsSection>
    </div>
  </AppPage>
</template>

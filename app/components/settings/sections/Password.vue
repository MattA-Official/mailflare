<script setup lang="ts">
// Settings -> Password: password, passkeys, single sign-on and two-step verification. Ported from
// upstream's src/app/(settings)/settings/security/page.tsx; devices are their own page under Credentials.
import { useSecurityStatus } from '~/utils/settings/account/security-status'


const { t } = useLanguage()
const security = useSecurityStatus()
</script>

<template>
  <AppPage id="settings-password" :title="t('settings.nav.password')">
    <UCard>
      <div class="space-y-6">
        <div>
          <h2 class="text-lg font-semibold text-highlighted">
            {{ t('signIn.methodsTitle') }}
          </h2>
          <p class="mt-1 text-sm text-muted">
            {{ t('signIn.methodsDescription') }}
          </p>
        </div>
        <div class="space-y-4">
          <h3 class="text-sm font-semibold text-highlighted">
            {{ t('signIn.passwordTitle') }}
          </h3>
          <SettingsAccountPasswordSettings />
        </div>
        <div id="passkeys" class="scroll-mt-6 space-y-4 border-t border-default pt-6">
          <div>
            <h3 class="text-sm font-semibold text-highlighted">
              {{ t('passkey.settingsTitle') }}
            </h3>
            <p class="mt-1 text-sm text-muted">
              {{ t('passkey.settingsDescription') }}
            </p>
          </div>
          <SettingsAccountPasskeySettings />
        </div>
        <div v-if="security.status.value?.oidc" id="single-sign-on" class="scroll-mt-6 border-t border-default pt-6">
          <SettingsAccountOidcSettings />
        </div>
      </div>
    </UCard>

    <UCard>
      <SettingsAccountTwoStepSettings />
    </UCard>

  </AppPage>
</template>

<script setup lang="ts">
// Settings -> Appearance: theme, text size and formats, then the reading layout and threading while Email is on.
// Ported from upstream's src/app/(settings)/settings/appearance/page.tsx.
const { t } = useLanguage()
const { isVisible } = useVisibleApps()
const mail = computed(() => isVisible('app-email'))
</script>

<template>
  <SettingsMailSettingsPage id="settings-appearance" :title="t('settings.nav.appearance')">
    <SettingsMailSettingsSection>
      <SettingsMailSettingsSubsection :title="t('settingsPage.inbox.appearance')" :description="t('settingsPage.inbox.appearanceDescription')">
        <SettingsMailAppearanceSettings />
      </SettingsMailSettingsSubsection>
      <SettingsMailSettingsSubsection v-if="mail" :title="t('settingsPage.inbox.readingLayout')" :description="t('settingsPage.inbox.readingLayoutDescription')">
        <SettingsMailReadingLayoutSettings />
      </SettingsMailSettingsSubsection>
    </SettingsMailSettingsSection>
    <SettingsMailSettingsSection v-if="mail" :title="t('settingsPage.appearance.threading')" :description="t('settingsPage.appearance.threadingDescription')">
      <SettingsMailThreadingSettings />
    </SettingsMailSettingsSection>
  </SettingsMailSettingsPage>
</template>

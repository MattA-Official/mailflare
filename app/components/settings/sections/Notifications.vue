<script setup lang="ts">
// Settings -> Notifications. Ported from upstream's src/app/(settings)/settings/notifications/page.tsx.
const { t } = useLanguage()
</script>

<template>
  <SettingsMailSettingsPage id="settings-notifications" :title="t('settingsPage.inbox.notifications')" :description="t('settingsPage.inbox.notificationsDescription')">
    <UCard>
      <div class="space-y-4">
        <SettingsMailBrowserNotificationSettings />
        <SettingsMailPushNotificationSettings />
      </div>
    </UCard>
  </SettingsMailSettingsPage>
</template>

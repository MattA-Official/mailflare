<script setup lang="ts">
// The app's own General screen, at upstream's address. Ported from upstream app-calendar
// src/pages/(admin)/general/page.tsx (the setting also stays on core General, as upstream keeps it).
definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

const { t } = useLanguage()
useHead({ title: () => t('account.calendar') })
</script>

<template>
  <AdminSystemPage id="app-calendar-general" :title="t('account.calendar')">
    <AdminAppSwitchSetting field="davEnabled" :label="t('general.davEnabled')" />
    <AdminActivitySwitches app="app-calendar" />
  </AdminSystemPage>
</template>

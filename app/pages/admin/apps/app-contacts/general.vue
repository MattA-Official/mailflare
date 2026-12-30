<script setup lang="ts">
// The app's own General screen, at upstream's address. Ported from upstream app-contacts
// src/pages/(admin)/general/page.tsx (the setting also stays on core General, as upstream keeps it).
definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

const { t } = useLanguage()
useHead({ title: () => t('navigation.contacts') })
</script>

<template>
  <AdminSystemPage id="app-contacts-general" :title="t('navigation.contacts')">
    <AdminAppSwitchSetting field="davContactsEnabled" :label="t('general.davContactsEnabled')" />
    <AdminActivitySwitches app="app-contacts" />
  </AdminSystemPage>
</template>

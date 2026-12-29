<script setup lang="ts">
// Settings -> Mailboxes -> one mailbox: upstream's settings modal shows the admin mailbox page.
defineProps<{ mailboxId: string }>()
const { t } = useLanguage()
const openSettings = useOpenSettings()
const address = ref('')
</script>

<template>
  <AppPage id="settings-mailbox" :title="address || t('mailbox.title')" :crumbs="[{ label: t('mailboxes.title'), onClick: () => openSettings('mailboxes') }, { label: address || t('mailbox.title') }]">
    <AdminEmailMailboxDetail :mailbox-id="mailboxId" @loaded="address = $event" />
  </AppPage>
</template>

<script setup lang="ts">
// Settings -> Mailboxes: upstream's settings modal shows the admin mailboxes page; its links stay in the modal.
const { t } = useLanguage()
const creating = ref(false)
</script>

<template>
  <AppPage id="settings-mailboxes" :title="t('mailboxes.title')" :crumbs="creating ? [{ label: t('mailboxes.title'), onClick: () => (creating = false) }, { label: t('mailboxes.createTitle') }] : undefined">
    <template #actions>
      <UButton v-if="creating" color="neutral" variant="ghost" :label="t('common.cancel')" @click="creating = false" />
      <UButton v-else icon="i-lucide-plus" :label="t('mailboxes.new')" @click="creating = true" />
    </template>
    <AdminEmailMailboxesList v-model:create-open="creating" />
  </AppPage>
</template>

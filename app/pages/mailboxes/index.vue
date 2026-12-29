<script setup lang="ts">
// Ported from legacy/src/app/(admin)/mailboxes/page.tsx; the body is shared with /settings/mailboxes.
definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', app: 'app-email', requireMailbox: true } })
const { t } = useLanguage()
const creating = ref(false)
</script>

<template>
  <AppPage id="mailboxes" :title="t(creating ? 'mailboxes.createTitle' : 'mailboxes.title')" :description="t(creating ? 'mailboxes.createDescription' : 'mailboxes.pageDescription')">
    <template #actions>
      <UButton v-if="creating" color="neutral" variant="ghost" :label="t('common.cancel')" @click="creating = false" />
      <UButton v-else icon="i-lucide-plus" :label="t('mailboxes.new')" @click="creating = true" />
    </template>
    <AdminEmailMailboxesList v-model:create-open="creating" />
  </AppPage>
</template>

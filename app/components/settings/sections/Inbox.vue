<script setup lang="ts">
// Settings -> Inbox, the Email app's settings, with Subscriptions and Rules as its sub pages
// (`?settings=inbox/subscriptions`, `inbox/rules`). Ported from upstream's app-email
// src/pages/(settings)/settings/inbox/page.tsx; theme and notifications have pages of their own.
// All subscriptions is `inbox/subscriptions/all`, or `inbox/subscriptions/all/<mailbox id>` for one mailbox
// (upstream: `&view=list&mailbox=`).
const props = defineProps<{ sub?: string }>()
const { t } = useLanguage()
const openSettings = useOpenSettings()
const settingsLink = useSettingsLink()
const modal = useSettingsModal()
const back = () => openSettings('inbox')
const toSubscriptions = () => openSettings('inbox/subscriptions')
const listing = computed(() => modal?.detail.value?.split('/')[0] === 'all')
const listMailbox = computed(() => modal?.detail.value?.split('/')[1])
const chooseMailbox = (id: string | undefined) => openSettings(id ? `inbox/subscriptions/all/${id}` : 'inbox/subscriptions/all', { replace: true })
</script>

<template>
  <SettingsSectionsRules v-if="props.sub === 'rules'" />
  <SettingsMailSettingsPage
    v-else-if="props.sub === 'subscriptions' && listing"
    id="settings-subscriptions-all"
    :title="t('subscriptions.allSubscriptions')"
    :description="t('subscriptions.description')"
    :crumbs="[{ label: t('settings.nav.inbox'), onClick: back }, { label: t('navigation.subscriptions'), onClick: toSubscriptions }, { label: t('subscriptions.allSubscriptions') }]"
  >
    <SettingsMailSubscriptions :mailbox-id="listMailbox" @choose-mailbox="chooseMailbox" />
  </SettingsMailSettingsPage>
  <SettingsMailSettingsPage v-else-if="props.sub === 'subscriptions'" id="settings-subscriptions" :title="t('navigation.subscriptions')" :crumbs="[{ label: t('settings.nav.inbox'), onClick: back }, { label: t('navigation.subscriptions') }]">
    <template #actions>
      <UButton color="neutral" variant="outline" :label="t('subscriptions.viewAll')" :to="settingsLink('inbox/subscriptions/all')" replace />
    </template>
    <UCard>
      <SettingsMailPromotionsSettings />
    </UCard>
  </SettingsMailSettingsPage>
  <SettingsMailSettingsPage v-else id="settings-inbox" :title="t('settings.nav.inbox')">
    <SettingsMailSettingsSection>
      <div>
        <SettingsMailRecipientAddressSettings />
        <SettingsMailShortcutsSettings />
        <SettingsMailRemoteContentSettings />
        <SettingsMailTrashRetentionSettings />
        <SettingsMailAutoReplyForm />
        <SettingsMailReadingLayoutSettings />
      </div>
    </SettingsMailSettingsSection>
    <SettingsMailSettingsSection>
      <SettingsAccountMailboxSignatureForm />
    </SettingsMailSettingsSection>
    <SettingsMailSettingsSection :title="t('settingsPage.appearance.threading')" :description="t('settingsPage.appearance.threadingDescription')">
      <SettingsMailThreadingSettings />
    </SettingsMailSettingsSection>
    <SettingsMailSettingsSection :title="t('settingsPage.inbox.compose')" :description="t('settingsPage.inbox.composeDescription')">
      <SettingsMailComposeDefaultsSettings />
    </SettingsMailSettingsSection>
    <SettingsMailSettingsSection :title="t('settingsPage.inbox.spamProtection')" :description="t('settingsPage.inbox.spamProtectionDescription')">
      <SettingsMailSpamFilterSettings />
    </SettingsMailSettingsSection>
  </SettingsMailSettingsPage>
</template>

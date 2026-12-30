<script setup lang="ts">
// Admin overview, ported from legacy/src/app/(admin)/admin/page.tsx. The licences card is not
// ported: the fork has no licence gate. Waiting database updates show as upstream's update banner, which opens
// the update card on System.
import type { TranslationKey } from '#lib/i18n/types'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', requireMailbox: true } })

const { t } = useLanguage()
const user = useCurrentUser()
useHead({ title: () => t('admin.title') })

interface AdminSection {
  to: string
  titleKey: TranslationKey
  descriptionKey: TranslationKey
  icon: string
  permission?: 'primary' | 'domains' | 'users' | 'sharedInboxes'
  /** Shown only while this app is on (fork: Email can be switched off). */
  app?: string
}

const sections: AdminSection[] = [
  { to: '/agent', titleKey: 'admin.nav.agent', descriptionKey: 'admin.section.agent', icon: 'i-lucide-bot', permission: 'primary' },
  { to: '/mailboxes', titleKey: 'admin.nav.mailboxes', descriptionKey: 'admin.section.mailboxes', icon: 'i-lucide-mail', app: 'app-email' },
  { to: '/shared-inboxes', titleKey: 'admin.nav.sharedInboxes', descriptionKey: 'admin.section.sharedInboxes', icon: 'i-lucide-inbox', permission: 'sharedInboxes', app: 'app-email' },
  { to: '/domains', titleKey: 'admin.nav.domains', descriptionKey: 'admin.section.domains', icon: 'i-lucide-globe', permission: 'domains' },
  { to: '/branding', titleKey: 'admin.nav.branding', descriptionKey: 'admin.section.branding', icon: 'i-lucide-palette', permission: 'primary' },
  { to: '/accounts', titleKey: 'admin.nav.accounts', descriptionKey: 'admin.section.accounts', icon: 'i-lucide-users' },
  { to: '/groups', titleKey: 'admin.nav.groups', descriptionKey: 'admin.section.groups', icon: 'i-lucide-network' },
  { to: '/shared-drives', titleKey: 'admin.nav.sharedDrives', descriptionKey: 'admin.section.sharedDrives', icon: 'i-lucide-hard-drive', permission: 'users' },
  { to: '/plugins', titleKey: 'admin.nav.plugins', descriptionKey: 'plugins.description', icon: 'i-lucide-puzzle', permission: 'primary' },
  { to: '/system', titleKey: 'admin.nav.system', descriptionKey: 'admin.section.system', icon: 'i-lucide-activity-square', permission: 'primary' },
  { to: '/api-keys', titleKey: 'admin.section.apiKeysTitle', descriptionKey: 'admin.section.apiKeys', icon: 'i-lucide-key-round', permission: 'primary' },
]

const { isVisible } = useVisibleApps()
const visible = computed(() => sections.filter((section) => {
  if (section.app && !isVisible(section.app)) return false
  const current = user.value
  if (!section.permission) return true
  if (!current) return false
  if (section.permission === 'primary') return current.isPrimaryAdmin
  if (section.permission === 'domains') return current.isPrimaryAdmin || current.canManageDomains
  if (section.permission === 'sharedInboxes') return current.isPrimaryAdmin || current.canManageMailboxes || current.canManageUsers
  return current.isPrimaryAdmin || current.canManageUsers
}))
</script>

<template>
  <AdminSystemPage id="admin" :title="t('admin.title')" :description="t('admin.description')">
    <div class="grid gap-4 lg:grid-cols-2">
      <AdminUpdateBanner v-if="user?.isPrimaryAdmin" />
      <UPageCard
        v-for="section in visible"
        :key="section.to"
        :to="section.to"
        :icon="section.icon"
        :title="t(section.titleKey)"
        :description="t(section.descriptionKey)"
        variant="subtle"
        spotlight
      />
    </div>
  </AdminSystemPage>
</template>

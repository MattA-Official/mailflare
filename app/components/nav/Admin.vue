<script setup lang="ts">
// The admin sidebar, ported from legacy/src/components/admin-nav.tsx. Links are hidden by permission;
// the pages enforce access themselves. The licences page is not ported.
import type { TranslationKey } from '#lib/i18n/types'
import { matchesAdminSearch } from '~/utils/admin/admin-search'

type Permission = 'primary' | 'domains' | 'users' | 'sharedInboxes'
type AdminLink = { href: string, labelKey: TranslationKey, icon: string, permission?: Permission, app?: string, exact?: boolean }

defineProps<{ collapsed?: boolean }>()

// `id` names a section for its remembered open state; it is not shown.
const sections: { id?: string, labelKey?: TranslationKey, links: AdminLink[] }[] = [
  {
    links: [
      { href: '/admin', labelKey: 'admin.nav.overview', icon: 'i-lucide-house', exact: true },
      { href: '/general', labelKey: 'admin.nav.general', icon: 'i-lucide-settings', permission: 'primary' },
      { href: '/accounts', labelKey: 'admin.nav.accounts', icon: 'i-lucide-users' },
      // Fork-only: groups of accounts that shared inboxes can be given to.
      { href: '/groups', labelKey: 'admin.nav.groups', icon: 'i-lucide-network' },
      { href: '/domains', labelKey: 'admin.nav.domains', icon: 'i-lucide-globe', permission: 'domains' },
      { href: '/api-keys', labelKey: 'admin.nav.apiKeys', icon: 'i-lucide-key-round', permission: 'primary' },
    ],
  },
  {
    id: 'Administration',
    labelKey: 'admin.nav.administration',
    links: [
      { href: '/agent', labelKey: 'admin.nav.agent', icon: 'i-lucide-sparkles', permission: 'primary' },
      // Fork-only: apps that sign in through Mailflare (OIDC provider).
      { href: '/apps', labelKey: 'admin.nav.apps', icon: 'i-lucide-app-window', permission: 'primary' },
      { href: '/plugins', labelKey: 'admin.nav.plugins', icon: 'i-lucide-puzzle', permission: 'primary' },
      { href: '/system', labelKey: 'admin.nav.system', icon: 'i-lucide-activity-square', permission: 'primary' },
      { href: '/activity', labelKey: 'admin.nav.activity', icon: 'i-lucide-activity', permission: 'primary' },
      { href: '/backups', labelKey: 'admin.nav.backups', icon: 'i-lucide-database', permission: 'primary' },
      { href: '/branding', labelKey: 'admin.nav.branding', icon: 'i-lucide-palette', permission: 'primary' },
    ],
  },
]

// Each app comes below the API keys, as upstream lists them: its logo and name, with its screens in a list
// when it has more than one (upstream's app `settings` entries of scope admin, then its plugins' pages).
type AdminAppScreen = { href: string, labelKey: TranslationKey, permission?: Permission }
const apps: { id: string, labelKey: TranslationKey, screens: AdminAppScreen[] }[] = [
  {
    id: 'app-email',
    labelKey: 'apps.email',
    screens: [
      { href: '/admin/apps/app-email/general', labelKey: 'admin.nav.general', permission: 'primary' },
      { href: '/mailboxes', labelKey: 'admin.nav.mailboxes' },
      // Fork-only: every shared inbox, for admins who manage them.
      { href: '/shared-inboxes', labelKey: 'admin.nav.sharedInboxes', permission: 'sharedInboxes' },
      { href: '/deliverability', labelKey: 'admin.nav.deliverability', permission: 'domains' },
      { href: '/routing', labelKey: 'admin.nav.routing', permission: 'domains' },
      { href: '/webhooks', labelKey: 'admin.nav.webhooks', permission: 'primary' },
    ],
  },
  {
    id: 'app-calendar',
    labelKey: 'account.calendar',
    screens: [{ href: '/admin/apps/app-calendar/general', labelKey: 'admin.nav.general', permission: 'primary' }],
  },
  {
    id: 'app-booking',
    labelKey: 'calendar.bookings',
    screens: [{ href: '/admin/apps/app-booking/general', labelKey: 'admin.nav.general', permission: 'primary' }],
  },
  {
    id: 'app-drive',
    labelKey: 'account.drive',
    screens: [
      { href: '/admin/apps/app-drive/general', labelKey: 'admin.nav.general', permission: 'primary' },
      // Fork-only: every shared drive, for admins who manage users.
      { href: '/shared-drives', labelKey: 'admin.nav.sharedDrives', permission: 'users' },
    ],
  },
  {
    id: 'app-contacts',
    labelKey: 'navigation.contacts',
    screens: [{ href: '/admin/apps/app-contacts/general', labelKey: 'admin.nav.general', permission: 'primary' }],
  },
]

const { t } = useLanguage()
// Back to the inbox, or to the landing page while Email is off for this account.
const { isVisible: isAppVisible } = useVisibleApps()
const { appName } = useBranding()
const home = computed(() => (isAppVisible('app-email') ? { to: '/inbox', label: t('navigation.inbox') } : { to: '/', label: appName.value }))
const user = useCurrentUser()

function canSee(link: { permission?: Permission, app?: string }): boolean {
  // Mail pages drop out while Email is switched off.
  if (link.app && !isAppVisible(link.app)) return false
  if (!link.permission) return true
  const current = user.value
  if (!current) return false
  if (link.permission === 'primary') return current.isPrimaryAdmin
  if (link.permission === 'domains') return current.isPrimaryAdmin || current.canManageDomains
  if (link.permission === 'sharedInboxes') return current.isPrimaryAdmin || current.canManageMailboxes || current.canManageUsers
  return current.isPrimaryAdmin || current.canManageUsers
}

// Then the admin pages of the plugins that belong to the app (primary admin only), as upstream's adminAppItems.
const pluginPages = usePluginAdminPages()

// The admin search in the top bar narrows the menu to pages whose name or wording mentions it.
const query = useAdminSearch()
const searching = computed(() => query.value.trim() !== '')
const visibleApps = computed(() => apps
  .filter(app => isAppVisible(app.id))
  .map((app) => {
    const label = t(app.labelKey)
    const plugins = user.value?.isPrimaryAdmin ? pluginPages.value.filter(page => page.app === app.id) : []
    const pluginLinks = plugins
      .filter(page => matchesAdminSearch(query.value, `/admin/plugins/${page.id}`, [page.title, label], t))
      .map(page => ({ href: `/admin/plugins/${page.id}`, label: page.title }))
    return {
      id: app.id,
      label,
      image: `/app-icons/${app.id}.png`,
      // Upstream counts the screens before the search narrows them, so a match keeps the list form.
      single: app.screens.filter(screen => canSee(screen)).length + plugins.length === 1,
      links: app.screens
        .filter(screen => canSee(screen) && matchesAdminSearch(query.value, screen.href, [t(screen.labelKey), label], t))
        .map(screen => ({ href: screen.href, label: t(screen.labelKey) }))
        .concat(pluginLinks),
    }
  })
  .filter(app => app.links.length > 0))
const visibleSections = computed(() => sections
  .map((section) => {
    const sectionLabel = section.labelKey ? t(section.labelKey) : ''
    return { ...section, links: section.links.filter(link => canSee(link) && matchesAdminSearch(query.value, link.href, [t(link.labelKey), sectionLabel], t)) }
  })
  .filter(section => section.links.length > 0 || (!section.id && visibleApps.value.length > 0)))
</script>

<template>
  <div class="flex flex-col gap-2">
    <!-- Back to mail, as in the settings sidebar. -->
    <NavItem :to="home.to" :label="home.label" icon="i-lucide-arrow-left" :collapsed="collapsed" active-path="/__never" />
    <NavSection
      v-for="section in visibleSections"
      :key="section.id ?? 'core'"
      :label="section.labelKey ? t(section.labelKey) : undefined"
      :storage-key="section.id ? `mailflare:nav:admin-section-open:${section.id}` : undefined"
      :collapsed="collapsed"
    >
      <NavItem v-for="link in section.links" :key="link.href" :to="link.href" :label="t(link.labelKey)" :icon="link.icon" :exact="link.exact" :collapsed="collapsed" />
      <template v-if="!section.id">
        <NavAdminApp v-for="app in visibleApps" :key="app.id" v-bind="app" :collapsed="collapsed" :searching="searching" />
      </template>
    </NavSection>
  </div>
</template>

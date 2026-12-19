// Settings sidebar sections, ported from legacy/src/components/settings/settings-nav-utils.ts.
// Owned by the account-settings workstream; the dashboard layout renders it for nav: 'settings'.
import type { TranslationKey } from '#lib/i18n/types'

export type SettingsNavItem = {
  href: string
  labelKey: TranslationKey
  /** Shown only to users who can manage mailboxes. */
  requiresMailboxAccess?: boolean
  /** Shown only while the account can open this app (fork: Email can be switched off). */
  app?: string
}

export type SettingsNavSection = {
  labelKey: TranslationKey
  items: SettingsNavItem[]
}

export const settingsNavSections: SettingsNavSection[] = [
  {
    labelKey: 'settings.nav.settings',
    items: [
      { href: '/settings/account', labelKey: 'settings.nav.account' },
      { href: '/settings/inbox', app: 'app-email', labelKey: 'settings.nav.inbox' },
      { href: '/settings/security', labelKey: 'settings.nav.security' },
      { href: '/settings/api-keys', labelKey: 'settings.nav.apiKeys' },
      { href: '/settings/app-passwords', labelKey: 'settings.nav.appPasswords' },
      { href: '/settings/rules', app: 'app-email', labelKey: 'settings.nav.rules' },
      // Fork-only: groups you belong to.
      { href: '/settings/groups', labelKey: 'groups.title' },
    ],
  },
  {
    labelKey: 'settings.nav.mailbox',
    items: [
      { href: '/settings/mailboxes', app: 'app-email', labelKey: 'admin.nav.mailboxes', requiresMailboxAccess: true },
      { href: '/settings/import', app: 'app-email', labelKey: 'settings.nav.import' },
      { href: '/settings/export', app: 'app-email', labelKey: 'settings.nav.export' },
    ],
  },
]

export function isActiveSettingsPath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function visibleSettingsNavSections(canManageMailboxes: boolean, isAppVisible: (id: string) => boolean = () => true): SettingsNavSection[] {
  return settingsNavSections
    .map(section => ({
      ...section,
      items: section.items.filter(item => (!item.requiresMailboxAccess || canManageMailboxes) && (!item.app || isAppVisible(item.app))),
    }))
    .filter(section => section.items.length)
}

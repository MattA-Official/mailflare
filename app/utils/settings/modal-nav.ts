// The settings modal's menu: General pages, then Extensions (one entry per app with its settings, then plugins of
// no app). Ported from upstream's src/components/settings/settings-nav-utils.ts; Groups is fork-only.
import type { TranslationKey } from '#lib/i18n/types'
import { matchesPageSearch } from '~/utils/admin/admin-search'

export type SettingsNavNode = { value: string, label: string }
export type SettingsNavEntry = SettingsNavNode & {
  icon?: string
  image?: string
  /** Sub pages, shown under the entry, which opens the first of them. */
  children: SettingsNavNode[]
}
export type SettingsNavGroup = { label: string, entries: SettingsNavEntry[] }

type CoreItem = { value: string, labelKey: TranslationKey, icon: string, search: string[], app?: string, children?: { id: string, labelKey: TranslationKey }[] }

const general: CoreItem[] = [
  { value: 'appearance', labelKey: 'settings.nav.appearance', icon: 'i-lucide-palette', search: ['settingsPage.appearance.', 'settings.theme.', 'settings.reading.', 'settings.threading.', 'settings.textSize.', 'settings.dateFormat.', 'settings.timeFormat.'] },
  { value: 'account', labelKey: 'settings.nav.account', icon: 'i-lucide-user-round', search: ['accountSettings.', 'settings.account.', 'settings.profile.', 'settings.timeZone.', 'settings.forwarding', 'avatar.', 'language.'] },
  { value: 'credentials/password', labelKey: 'settings.nav.password', icon: 'i-lucide-key-round', search: ['settings.password.', 'signIn.', 'passkey.', 'twoStep.', 'mfa.'] },
  {
    value: 'credentials',
    labelKey: 'settings.nav.credentials',
    icon: 'i-lucide-shield-check',
    search: ['settingsPage.security.', 'devices.', 'apiKeys.', 'appPasswords.', 'settingsPage.appPasswords.', 'emailClients.', 'mcp.'],
    children: [
      { id: 'api-keys', labelKey: 'settings.nav.apiKeys' },
      { id: 'app-passwords', labelKey: 'settings.nav.appPasswords' },
      { id: 'mcp', labelKey: 'settings.nav.mcpCredentials' },
      { id: 'devices', labelKey: 'settings.nav.devices' },
    ],
  },
  { value: 'notifications', labelKey: 'settingsPage.inbox.notifications', icon: 'i-lucide-bell', search: ['settings.notifications.', 'settings.push.'] },
  { value: 'import-export', labelKey: 'settings.nav.importExport', icon: 'i-lucide-download', app: 'app-email', search: ['import.', 'importPage.', 'importJobs.', 'export.'] },
  // Fork-only: the groups you belong to.
  { value: 'groups', labelKey: 'groups.title', icon: 'i-lucide-users-round', search: ['groups.'] },
]

/** Email's settings, listed under Extensions. Subscriptions and Rules are Inbox's sub pages, side by side with it. */
const email: { value: string, labelKey: TranslationKey, search: string[], mailboxes?: boolean }[] = [
  { value: 'inbox', labelKey: 'settings.nav.inbox', search: ['settingsPage.inbox.', 'settings.signature.', 'settings.compose.', 'settings.spam.', 'autoReply.', 'settings.shortcuts.'] },
  { value: 'inbox/subscriptions', labelKey: 'navigation.subscriptions', search: ['promotions.', 'subscriptions.'] },
  { value: 'inbox/rules', labelKey: 'settings.nav.rules', search: ['rules.', 'inboxRules.'] },
  { value: 'mailboxes', labelKey: 'admin.nav.mailboxes', search: ['mailboxes.', 'mailbox.'], mailboxes: true },
]

export function settingsNavFor(options: {
  t: (key: TranslationKey) => string
  query: string
  isAppVisible: (id: string) => boolean
  canManageMailboxes: boolean
  plugins: readonly { id: string, title: string }[]
}): SettingsNavGroup[] {
  const { t, query, isAppVisible, canManageMailboxes, plugins } = options
  const matches = (names: string[], prefixes: string[] = []) => matchesPageSearch(query, prefixes, names, t)
  const generalLabel = t('settings.nav.general')
  const generalEntries = general
    .filter(item => (!item.app || isAppVisible(item.app)) && matches([t(item.labelKey), generalLabel], item.search))
    .map(item => ({
      value: item.value,
      label: t(item.labelKey),
      icon: item.icon,
      children: (item.children ?? []).map(child => ({ value: `${item.value}/${child.id}`, label: t(child.labelKey) })),
    }))
  const extensions: SettingsNavEntry[] = []
  if (isAppVisible('app-email')) {
    const name = t('apps.email')
    // Fork: plugin pages do not name their app; every plugin in this build with a settings page is Email's, so
    // they are listed only while Email is on.
    const children = [
      ...email.filter(item => (!item.mailboxes || canManageMailboxes) && matches([t(item.labelKey), name], item.search)).map(item => ({ value: item.value, label: t(item.labelKey) })),
      ...plugins.filter(plugin => matches([plugin.title, name])).map(plugin => ({ value: `plugins/${plugin.id}`, label: plugin.title })),
    ]
    if (children.length) extensions.push({ value: children[0]!.value, label: name, image: '/app-icons/app-email.png', children })
  }
  return [
    { label: generalLabel, entries: generalEntries },
    { label: t('settings.nav.extensions'), entries: extensions },
  ].filter(group => group.entries.length > 0)
}

/** Whether the page at `current` is `value` or one of its sub pages. */
export function isSettingsValueAt(current: string, value: string): boolean {
  return current === value || current.startsWith(`${value}/`)
}

// Ported from upstream's src/components/admin-search-utils.ts.
import en from '#lib/i18n/en.json'
import type { TranslationKey } from '#lib/i18n/types'

// Text keys each admin page uses, so a search can find a setting by its wording and not only by the page name.
const pageKeyPrefixes: Record<string, string[]> = {
  '/admin': ['admin.title'],
  '/domains': ['domains.', 'dns.'],
  '/api-keys': ['apiKeys.', 'adminKeys.'],
  '/general': ['general.'],
  '/agent': ['agentAdmin.'],
  '/accounts': ['accounts.'],
  '/activity': ['activity.'],
  '/backups': ['backups.'],
  '/branding': ['branding.'],
  '/mailboxes': ['mailboxes.', 'mailbox.'],
  '/deliverability': ['deliverability.', 'dmarc.', 'mtasts.', 'tls.'],
  '/routing': ['routingAdmin.'],
  '/webhooks': ['webhooks.'],
  '/spam-filter': ['spamFilter.'],
  '/groups': ['groups.'],
  '/shared-inboxes': ['sharedInboxes.'],
  '/shared-drives': ['sharedDrives.'],
  '/plugins': ['plugins.'],
}

const allKeys = Object.keys(en) as TranslationKey[]

export function matchesAdminSearch(query: string, href: string, names: string[], t: (key: TranslationKey) => string, prefixes?: string[]): boolean {
  return matchesPageSearch(query, prefixes ?? pageKeyPrefixes[href] ?? [], names, t)
}

/** True when the query is in one of the page's names, or in any text whose key starts with one of its prefixes. */
export function matchesPageSearch(query: string, prefixes: string[], names: string[], t: (key: TranslationKey) => string): boolean {
  const needle = query.trim().toLocaleLowerCase()
  if (!needle) return true
  const includes = (text: string) => text.toLocaleLowerCase().includes(needle)
  if (names.some(includes)) return true
  return allKeys.some(key => prefixes.some(prefix => key.startsWith(prefix)) && includes(t(key)))
}

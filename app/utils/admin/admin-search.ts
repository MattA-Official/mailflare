// Ported from upstream's src/components/admin-search-utils.ts.
import en from '#lib/i18n/en.json'
import type { TranslationKey } from '#lib/i18n/types'

// Text keys each admin page uses, so a search can find a setting by its wording and not only by the page name.
const pageKeyPrefixes: Record<string, string[]> = {
  '/admin': ['admin.title'],
  '/domains': ['domains.', 'dns.'],
  '/api-keys': ['apiKeys.', 'adminKeys.'],
  // Core General now holds only what an app has not taken to its own screen yet.
  '/general': ['general.drive', 'general.dav', 'general.unitGb'],
  // Email's General screen (upstream app-email's `search` list).
  '/admin/apps/app-email/general': ['general.attachments', 'general.maxAttachments', 'general.appliesToMax', 'general.directAttach', 'general.linksExpire', 'spamFilter.brands'],
  '/agent': ['agentAdmin.'],
  '/accounts': ['accounts.'],
  '/activity': ['activity.'],
  '/backups': ['backups.'],
  '/branding': ['branding.'],
  '/mailboxes': ['mailboxes.', 'mailbox.'],
  '/deliverability': ['deliverability.', 'dmarc.', 'mtasts.', 'tls.'],
  '/routing': ['routingAdmin.'],
  '/webhooks': ['webhooks.'],
  '/admin/plugins/email-spamlite': ['spamFilter.title', 'spamFilter.blocklists', 'spamFilter.spamhaus', 'spamFilter.abusech', 'spamFilter.domainAge'],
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

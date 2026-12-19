// The views over all inboxes, in menu order. Ported from upstream's plugin-email-unified-inbox src/components/views.ts.
// Upstream's last view, Subscriptions, is left out until the fork has that page (docs/PORTING.md, UI backlog).
import type { TranslationKey } from '#lib/i18n/types'
import type { MessageFolder } from '~/types/messages'

export const UNIFIED_VIEWS: { href: string, labelKey: TranslationKey, icon: string, folder: MessageFolder }[] = [
  { href: '/inbox', labelKey: 'navigation.inbox', icon: 'i-lucide-inbox', folder: 'inbox' },
  { href: '/promotions', labelKey: 'navigation.promotions', icon: 'i-lucide-tag', folder: 'promotions' },
  { href: '/starred', labelKey: 'navigation.starred', icon: 'i-lucide-star', folder: 'starred' },
  { href: '/snoozed', labelKey: 'navigation.snoozed', icon: 'i-lucide-clock', folder: 'snoozed' },
  { href: '/sent', labelKey: 'navigation.sent', icon: 'i-lucide-send', folder: 'sent' },
  { href: '/scheduled', labelKey: 'navigation.scheduled', icon: 'i-lucide-calendar-clock', folder: 'scheduled' },
  { href: '/drafts', labelKey: 'navigation.drafts', icon: 'i-lucide-file-text', folder: 'drafts' },
  { href: '/archived', labelKey: 'navigation.archived', icon: 'i-lucide-archive', folder: 'archived' },
  { href: '/spam', labelKey: 'navigation.spam', icon: 'i-lucide-shield-alert', folder: 'spam' },
  { href: '/trash', labelKey: 'navigation.trash', icon: 'i-lucide-trash-2', folder: 'trash' },
]

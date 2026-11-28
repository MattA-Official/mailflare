// Ported from legacy/src/components/contacts/contact-details-types.d.ts.
import type { ContactDetailsData } from '#lib/contacts/details-types'

export type ContactDetailsRecord = {
  email: string
  displayName: string | null
  hasAvatar: boolean
  source: 'manual' | 'inbound' | 'outbound' | 'import' | null
  blocked: boolean
  lastSeenAt: string | null
  /** Phones, addresses and so on brought in by a contact import. */
  details?: ContactDetailsData
}

export type ContactDetailsResponse = {
  contact?: ContactDetailsRecord
  error?: string
}

/** Detail of the `mailflare:contact-changed` window event. */
export type ContactChangedDetail = { email: string, displayName: string }

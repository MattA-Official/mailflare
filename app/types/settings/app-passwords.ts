// Ported from upstream's src/components/settings/app-passwords-types.d.ts.
export type AppPasswordSummary = {
  id: string
  name: string
  /** An older JMAP-only key, listed beside app passwords. */
  legacy: boolean
  protocols: string[]
  createdAt: string
  lastUsedAt: string | null
  lastUsedProtocol: string | null
  lastUsedIp: string | null
}

export type AppPasswordList = {
  appPasswords: AppPasswordSummary[]
  /** The scopes this server can serve, in the order to offer them. */
  availableProtocols: string[]
  /** Full `/jmap/session` URL from APP_URL or the request origin, for apps that do not do /.well-known discovery. */
  jmapSessionUrl?: string
  /** What the page needs to explain calendar and contacts sync and to build its addresses. */
  dav: DavStatus
}

export type DavStatus = {
  /** Either of the two administrator switches is on. */
  enabled: boolean
  /** CalDAV (calendar sync) switch. */
  calendarSync: boolean
  /** CardDAV (contacts sync) switch. */
  contactsSync: boolean
  userId: string
  /** The account address, a sensible username for the device. */
  email: string
  /** Off for this user means the calendar part answers 403 while contacts still sync. */
  calendarEnabled: boolean
  isAdmin: boolean
  /** APP_URL or the request origin: the address devices use. */
  origin?: string
}

export type NewAppPassword = {
  name: string
  protocols: string[]
  mailboxIds: string[]
}

export type CreatedAppPassword = NewAppPassword & {
  id: string
  /** The password itself, returned once. */
  key: string
}

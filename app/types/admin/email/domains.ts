import type { PendingDomainDeletion } from '#lib/domains/deletion-types'
import type { LoginEmailBlock } from '#lib/profile/login-email-types'
// Ported from legacy/src/app/(admin)/domains/types.d.ts. The fork is Cloudflare only, so the only
// providers are Cloudflare and none; the database columns keep upstream's wider set.
export type SendingProvider = 'none' | 'cloudflare'
export type ReceivingProvider = 'none' | 'cloudflare'

export interface Domain {
  id: string
  hostname: string
  status: string
  routingEnabled: boolean
  sendingEnabled: boolean
  sendingRequested: boolean
  sendingProvider: SendingProvider | string
  receivingProvider: ReceivingProvider | string
  zoneId: string
  /** Added with DNS skipped: the Cloudflare zone is attached on first setup. */
  dnsSkipped?: boolean
  isPrimary?: boolean
  /** Set while the domain waits to be removed. */
  pendingDeletion?: PendingDomainDeletion | null
}

export type LoginEmailOffer = { current: string, next: string, renamesMailbox: boolean }
export type LoginEmailBlocked = { reason: LoginEmailBlock, current: string, next: string }
export type SetPrimaryPreview = { loginEmail: LoginEmailOffer | null, blocked: LoginEmailBlocked | null }
export type SetPrimaryOffer = SetPrimaryPreview & { domain: Domain }

export interface DomainPreflight {
  hostname: string
  zone: { id: string, name: string }
}

export interface DomainPreflightResponse {
  ok: boolean
  domain?: DomainPreflight
  error?: string
}

export interface DnsRecord {
  type?: string
  name?: string
  content?: string
  priority?: number
}

export type DnsAuthRecord = 'mx' | 'spf' | 'dkim' | 'dmarc'
export type DnsAuthStatus = 'ok' | 'missing' | 'unknown'

export interface DnsAuthCheck {
  record: DnsAuthRecord
  label: string
  name: string
  status: DnsAuthStatus
  found: string[]
  /** Set when public DNS shows nothing: whether the Cloudflare zone already holds the record. */
  inZone?: boolean
}

export type DomainDnsAudit = Record<DnsAuthRecord, DnsAuthCheck>

export interface DnsStatusSummary {
  routing: { configured: boolean, missing: string[] }
  sending: { configured: boolean, records: string[] }
  auth?: Record<DnsAuthRecord, DnsAuthStatus>
}

export interface DomainDnsView {
  routing: { records: DnsRecord[], missing: DnsRecord[], status?: string }
  sending: DnsRecord[]
  sendingEnabled: boolean
  dkimSelector?: string
  sendingSubdomain?: { name: string, tag: string }
  audit?: DomainDnsAudit
}

export interface DomainsResponse {
  domains: Domain[]
  /** Only the primary admin may choose the primary domain. */
  canSetPrimary?: boolean
  dns?: Record<string, DnsStatusSummary>
}

export interface MxConflictRecord { content: string, priority: number }

/** The fields a failed setup response can carry; 409 MX_CONFLICT lists the records in the way. */
export interface SetupResponse {
  error?: string
  code?: string
  warning?: string
  records?: MxConflictRecord[]
  domain?: Domain
  dns?: DomainDnsView
  [key: string]: unknown
}

export interface CreateDomainInput {
  hostname: string
  enableRouting?: boolean
  enableSending?: boolean
  replaceMxRecords?: boolean
  skipDns?: boolean
  sendingProvider?: SendingProvider
  receivingProvider?: ReceivingProvider
}

export interface TrackingHostResponse { hostname: string | null, available: boolean, canAttach?: boolean }

/** One row of a domain's DNS records table. Ported from upstream's domains/types.d.ts. */
export interface DnsTableRecord {
  type: string
  name: string
  value: string
  priority?: number | null
  status?: string
  /** Creates the record, offered while it is missing. */
  setup?: { label: string, title: string, busy: boolean, run: () => void }
}

/** Whether Mailflare writes the records (automatic) or the table lists them to copy (custom). */
export type DnsMode = 'automatic' | 'custom'

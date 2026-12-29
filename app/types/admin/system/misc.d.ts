// Ported from the types.d.ts files beside upstream's admin pages (legacy/src/app/(admin)).
import type { AgentModelOption, AgentModelRates, AgentProviderKind, AgentProviderPreset, AgentProviderPublicConfig } from '#lib/agent/provider-types'
import type { BackupTableGroupId } from '#lib/backups/types'

export interface AdminApiKey {
  id: string
  name: string
  prefix: string
  kind: 'legacy' | 'mcp'
  scopes: string
  createdAt?: string
  lastUsedAt?: string | null
}

export interface GeneralSettings {
  outboundAttachmentMaxMb: number
  outboundAttachmentCeilingMb: number
  /** Encoded message size in MB up to which files stay attached (1 to 25, default 20). */
  outboundDirectAttachMb: number
  /** Per-user Drive cap in GB; null when unlimited. */
  driveStorageLimitGb: number | null
  /** CalDAV calendar sync; off until an administrator turns it on. */
  davEnabled: boolean
  /** CardDAV contacts sync; off until an administrator turns it on. */
  davContactsEnabled: boolean
  /** The sentence above the Shared Files cards is sent with the message. */
  sharedFilesNoticeEnabled: boolean
  /** The administrator's own sentence; null uses the translated default. */
  sharedFilesNoticeText: string | null
  /** How long the download links stay valid, in days; 0 means they never expire. */
  sharedFilesLinkDays: number
  /** Fixed language for the notice; null follows the sender's language. */
  sharedFilesNoticeLocale: string | null
  /** Attachment-like cards, or a plain list of links. */
  sharedFilesCardStyle: 'card' | 'links'
}

export type AgentAdminConfig = AgentProviderPublicConfig
export interface AgentAdminSettingsResponse { config: AgentAdminConfig, assistantEnabled: boolean, cloudflareAvailable: boolean }
export interface AgentEnabledResponse { assistantEnabled: boolean }
export interface AgentAdminModelsResponse { models: AgentModelOption[], source: 'catalog' | 'suggested' }
export interface AgentAdminForm { provider: AgentProviderKind, preset: AgentProviderPreset, baseUrl: string, apiKey: string, model: string, rates: Record<string, AgentModelRates> }

export interface AiUsageRow { id: string, createdAt: string, provider: string, model: string, source: string, inputTokens: number | null, outputTokens: number | null, costUsdMicros: number | null }
export interface AiUsageDaily { date: string, requests: number, inputTokens: number, outputTokens: number }
export interface AiUsageTotals { requests: number, inputTokens: number, outputTokens: number, totalTokens: number, costUsdMicros: number, pricedRequests: number }
export interface AiUsageResponse { totals: AiUsageTotals, daily: AiUsageDaily[], timeZone: string, rows: AiUsageRow[], page: number, pageSize: number, totalPages: number }

export interface ActivityMetadata {
  ipAddress?: string
  city?: string | null
  country?: string | null
  device?: string
  platform?: string
  userAgent?: string
}

export interface ActivityLog {
  id: string
  action: 'auth.login' | 'auth.logout' | string
  metadata: string | null
  createdAt: string
  actorEmail: string | null
  label?: string | null
  group?: string
  detail?: string
}

export type BackupScheduleType = 'daily' | 'weekly' | 'monthly'
export type BackupStatus = 'queued' | 'running' | 'completed' | 'failed'

export interface BackupSettings {
  id: string
  enabled: boolean
  scheduleType: BackupScheduleType
  scheduleValue: number | null
  retentionEnabled: boolean
  retentionDays: number
  excludedTableGroups: BackupTableGroupId[]
  updatedAt: string
}

export interface BackupItem {
  id: string
  status: BackupStatus
  trigger: 'manual' | 'scheduled'
  filename: string | null
  size: number | null
  error: string | null
  createdAt: string
  startedAt: string | null
  completedAt: string | null
}

export interface BackupsResponse {
  /** Apps with data that can be left out; required ones are always backed up. */
  sections: { id: string, name: string, required: boolean }[]
  settings: BackupSettings
  backups: BackupItem[]
  configuration: { configured: boolean, missing: string[] }
}

export interface MigrationStatusResponse {
  applied?: string[]
  pending: string[]
  ready: boolean
  unknown: string[]
}

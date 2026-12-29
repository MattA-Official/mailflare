// Ported from upstream's plugin-app-email src/pages/(admin)/deliverability/utils.ts.
import { formatUserDate } from '#lib/time/utils'
import { ApiError, api } from '~/utils/auth-client'
import type { DeliverabilitySettings, DmarcOverview, DmarcRange, DmarcStats, DnsAudit, DnsRecordName, DomainOption, MtaStsBody, MtaStsOverview, MtaStsState, ReportsResponse, SendingStats, SuppressionMode, SuppressionPage, TlsOverview, TlsRptResponse } from '~/types/admin/email/deliverability'

export const PAGE_SIZE = 50

const base = (domainId: string) => `/api/deliverability/${encodeURIComponent(domainId)}`

export async function fetchDomains(): Promise<DomainOption[]> {
  const { domains } = await api<{ domains: DomainOption[] }>('/api/domains')
  return domains.map(({ id, hostname }) => ({ id, hostname }))
}

export const fetchSettings = () => api<DeliverabilitySettings>('/api/deliverability/settings')

export const saveMode = (suppressionMode: SuppressionMode) => api<DeliverabilitySettings>('/api/deliverability/settings', { method: 'PUT', body: { suppressionMode } })

export function fetchSuppressions(domainId: string, query: { q: string, offset: number }): Promise<SuppressionPage> {
  const params = new URLSearchParams({ offset: String(query.offset), limit: String(PAGE_SIZE) })
  if (query.q.trim()) params.set('q', query.q.trim())
  return api(`${base(domainId)}/suppressions?${params}`)
}

export async function addSuppression(domainId: string, email: string): Promise<void> {
  await api(`${base(domainId)}/suppressions`, { method: 'POST', body: { email } })
}

export async function deleteSuppression(domainId: string, id: string): Promise<void> {
  await api(`${base(domainId)}/suppressions/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function confirmSuppression(domainId: string, id: string): Promise<void> {
  await api(`${base(domainId)}/suppressions/${encodeURIComponent(id)}`, { method: 'PATCH' })
}

export const formatEventDate = (value: string) => formatUserDate(value, { dateStyle: 'medium', timeStyle: 'short' })

export const fetchOverview = (domainId: string) => api<DmarcOverview>(base(domainId))

export const fetchDmarc = (domainId: string, days: DmarcRange) => api<DmarcStats>(`${base(domainId)}/dmarc?days=${days}`)

export const putReports = (domainId: string, body: { enabled?: boolean, alertEmail?: boolean, confirm?: boolean, previewed?: { before: string | null, after: string | null } }) =>
  api<ReportsResponse>(`${base(domainId)}/reports`, { method: 'PUT', body })

export async function acknowledgeAlert(domainId: string, alertId: string): Promise<void> {
  await api(`${base(domainId)}/alerts/${encodeURIComponent(alertId)}`, { method: 'PATCH' })
}

export const fetchTls = (domainId: string, days: DmarcRange) => api<TlsOverview>(`${base(domainId)}/tls?days=${days}`)

export const putTlsRpt = (domainId: string, enabled: boolean) => api<TlsRptResponse>(`${base(domainId)}/tls-rpt`, { method: 'PUT', body: { enabled } })

export const fetchMtaSts = (domainId: string) => api<MtaStsOverview>(`${base(domainId)}/mta-sts`)

export const putMtaSts = (domainId: string, body: MtaStsBody) => api<{ kind: 'ok', state: MtaStsState }>(`${base(domainId)}/mta-sts`, { method: 'PUT', body })

export async function postMtaStsVerified(domainId: string): Promise<void> {
  await api(`${base(domainId)}/mta-sts/verified`, { method: 'POST' })
}

export const fetchSending = (domainId: string, days: DmarcRange) => api<SendingStats>(`${base(domainId)}/sending?days=${days}`)

export async function fetchDnsAudit(domainId: string): Promise<DnsAudit> {
  const { dns } = await api<{ dns: { audit: DnsAudit } }>(`/api/domains/${encodeURIComponent(domainId)}/dns`)
  return dns.audit
}

export async function setupDnsRecord(domainId: string, record: DnsRecordName): Promise<DnsAudit> {
  const { dns } = await api<{ dns: { audit: DnsAudit } }>(`/api/domains/${encodeURIComponent(domainId)}/dns/setup`, { method: 'POST', body: { record } })
  return dns.audit
}

/** The `code` a deliverability endpoint answers with, for the error keys in the dmarc and mta-sts utils. */
export const errorCode = (cause: unknown): string | undefined => {
  const data = cause instanceof ApiError ? cause.data : null
  const code = data && typeof data === 'object' ? (data as { code?: unknown }).code : undefined
  return typeof code === 'string' ? code : undefined
}

/** An older Mailflare has no such address (404) or method (405). */
export const isOlderServer = (cause: unknown) => cause instanceof ApiError && [404, 405].includes(cause.status)

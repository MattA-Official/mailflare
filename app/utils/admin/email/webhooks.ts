// Ported from legacy/src/app/(admin)/webhooks/utils.ts.
import type { TranslationKey } from '#lib/i18n/types'
import { formatUserDate } from '#lib/time/utils'
import { api } from '~/utils/auth-client'
import type { CreateWebhookInput, UpdateWebhookInput, Webhook, WebhookActivityData, WebhookDelivery, WebhookDeliveryStatus, WebhookEvent } from '~/types/admin/email/webhooks'

export const WEBHOOK_EVENTS: { value: WebhookEvent, labelKey: TranslationKey, hintKey: TranslationKey }[] = [
  { value: 'message.inbound', labelKey: 'webhooks.event.inbound', hintKey: 'webhooks.event.inboundHint' },
  { value: 'message.outbound', labelKey: 'webhooks.event.outbound', hintKey: 'webhooks.event.outboundHint' },
  { value: 'message.failed', labelKey: 'webhooks.event.failed', hintKey: 'webhooks.event.failedHint' },
]

export const DELIVERY_STATUS_LABELS = {
  pending: 'webhooks.status.pending',
  delivered: 'webhooks.status.delivered',
  failed: 'webhooks.status.failed',
  retrying: 'webhooks.status.retrying',
  exhausted: 'webhooks.status.exhausted',
} as const satisfies Record<WebhookDeliveryStatus, TranslationKey>

export const DELIVERY_STATUS_COLORS = {
  delivered: 'success',
  failed: 'error',
  exhausted: 'error',
  retrying: 'warning',
  pending: 'neutral',
} as const satisfies Record<WebhookDeliveryStatus, string>

export async function fetchWebhooks(): Promise<Webhook[]> {
  return (await api<{ webhooks?: Webhook[] }>('/api/webhooks')).webhooks ?? []
}

/** The graph's series, each a colour in UChart, and the statuses each counts. Ported from upstream app-email's webhooks/utils.ts. */
export const ACTIVITY_SERIES: { key: 'delivered' | 'failed' | 'retrying' | 'pending', statuses: WebhookDeliveryStatus[], labelKey: TranslationKey, color: string }[] = [
  { key: 'delivered', statuses: ['delivered'], labelKey: 'webhooks.status.delivered', color: 'var(--ui-success)' },
  { key: 'failed', statuses: ['failed', 'exhausted'], labelKey: 'webhooks.status.failed', color: 'var(--ui-error)' },
  { key: 'retrying', statuses: ['retrying'], labelKey: 'webhooks.status.retrying', color: 'var(--ui-warning)' },
  { key: 'pending', statuses: ['pending'], labelKey: 'webhooks.status.pending', color: 'var(--ui-border-accented)' },
]

/** One entry per day, oldest first, ending today, in the browser's time zone. */
export function bucketByDay(points: WebhookActivityData['points'], count: number) {
  const days = Array.from({ length: count }, (_, index) => {
    const date = new Date()
    date.setDate(date.getDate() - (count - 1 - index))
    return { key: date.toDateString(), label: formatUserDate(date, { month: 'short', day: 'numeric' }), delivered: 0, failed: 0, retrying: 0, pending: 0, total: 0 }
  })
  const byKey = new Map(days.map(day => [day.key, day]))
  for (const point of points) {
    const numeric = typeof point.createdAt === 'number' ? point.createdAt : Date.parse(String(point.createdAt))
    const day = byKey.get(new Date(numeric < 1e12 ? numeric * 1000 : numeric).toDateString())
    const series = ACTIVITY_SERIES.find(item => item.statuses.includes(point.status))
    if (!day || !series) continue
    day[series.key] += 1
    day.total += 1
  }
  return days
}

export function fetchActivity(): Promise<WebhookActivityData> {
  return api<WebhookActivityData>('/api/webhooks/events')
}

/** The newest events across webhooks, or of one webhook. */
export async function fetchEvents(webhookId: string | null): Promise<WebhookDelivery[]> {
  const filter = webhookId ? `&webhookId=${encodeURIComponent(webhookId)}` : ''
  return (await api<{ events?: WebhookDelivery[] }>(`/api/webhooks/events?limit=100${filter}`)).events ?? []
}

export async function fetchDeliveries(webhookId: string): Promise<WebhookDelivery[]> {
  return (await api<{ deliveries?: WebhookDelivery[] }>(`/api/webhooks/${webhookId}/deliveries?limit=50`)).deliveries ?? []
}

export function createWebhook(input: CreateWebhookInput) {
  // A 401 means "confirm it is you", not "signed out": the page opens the step-up dialog.
  return api<{ id: string, secret: string }>('/api/webhooks', { method: 'POST', body: input, redirectOnUnauthorized: false })
}

export function updateWebhook(id: string, input: UpdateWebhookInput) {
  return api<{ ok: boolean, secret?: string }>(`/api/webhooks/${id}`, { method: 'PATCH', body: input, redirectOnUnauthorized: false })
}

export function deleteWebhook(id: string) {
  return api(`/api/webhooks/${id}`, { method: 'DELETE' })
}

export function testWebhook(id: string) {
  return api<{ deliveryId: string, status: string }>(`/api/webhooks/${id}/test`, { method: 'POST' })
}

export function retryDelivery(webhookId: string, deliveryId: string) {
  return api<{ status: string }>(`/api/webhooks/${webhookId}/deliveries/${deliveryId}/retry`, { method: 'POST' })
}

/** Drizzle timestamps arrive as epoch seconds when they bypass the column mapper. */
export function formatTimestamp(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  const numeric = typeof value === 'number' ? value : Date.parse(String(value))
  if (!Number.isFinite(numeric)) return '—'
  const ms = numeric < 1e12 ? numeric * 1000 : numeric
  return formatUserDate(new Date(ms), { dateStyle: 'medium', timeStyle: 'short' })
}

export function formatDuration(ms: number | null): string {
  if (ms === null || ms === undefined) return '—'
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
}

export function isRetryable(delivery: WebhookDelivery): boolean {
  return delivery.status !== 'delivered'
}

/** Time of day when today, "Mar 4" this year, otherwise "Mar 4, 2025". */
export function formatShortTime(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  const numeric = typeof value === 'number' ? value : Date.parse(String(value))
  if (!Number.isFinite(numeric)) return '—'
  const date = new Date(numeric < 1e12 ? numeric * 1000 : numeric)
  const day = (input: Date) => formatUserDate(input, { year: 'numeric', month: 'short', day: 'numeric' })
  const year = (input: Date) => formatUserDate(input, { year: 'numeric' })
  const now = new Date()
  if (day(date) === day(now)) return formatUserDate(date, { timeStyle: 'short' })
  if (year(date) === year(now)) return formatUserDate(date, { month: 'short', day: 'numeric' })
  return day(date)
}

// Ported from legacy/src/app/(admin)/webhooks/types.d.ts.
export type WebhookEvent = 'message.inbound' | 'message.outbound' | 'message.failed'

export interface WebhookDeliveryStats {
  total: number
  delivered: number
  failing: number
  pending: number
  lastAttemptAt: number | null
}

export interface Webhook {
  id: string
  url: string
  description: string | null
  events: WebhookEvent[]
  enabled: boolean
  maxAttempts: number
  createdAt: string | number
  stats: WebhookDeliveryStats
}

export type WebhookDeliveryStatus = 'pending' | 'delivered' | 'failed' | 'retrying' | 'exhausted'

export interface WebhookDelivery {
  id: string
  eventType: string
  status: WebhookDeliveryStatus
  attempts: number
  maxAttempts: number
  responseStatus: number | null
  error: string | null
  durationMs: number | null
  lastAttemptAt: string | number | null
  nextRetryAt: string | number | null
  createdAt: string | number
  payload?: string
  /** Set in the list across all webhooks. */
  webhookId?: string
  target?: string
}

export interface CreateWebhookInput {
  /** Step-up grant, sent when the server asks to confirm the webhook. */
  stepUpToken?: string
  url: string
  description?: string
  events: WebhookEvent[]
  maxAttempts: number
}

export interface UpdateWebhookInput {
  stepUpToken?: string
  url?: string
  description?: string | null
  events?: WebhookEvent[]
  enabled?: boolean
  maxAttempts?: number
  rotateSecret?: true
}

export interface WebhookActivityData {
  /** Missing on a Mailflare without the event list. */
  list?: boolean
  days: number
  points: { status: WebhookDeliveryStatus, createdAt: string | number }[]
  recent: { id: string, eventType: string, status: WebhookDeliveryStatus, target: string, createdAt: string | number }[]
}

// "Move to Promotions / Inbox" for a list row or the open message, with its result toast and the
// "Always for <sender>" follow-up. Ported from app-email's lib/promotions/move-client.ts; the toast
// (promotion-toast.tsx) is a Nuxt UI toast, which already pauses its countdown on hover and focus.
import { canOfferAlways, moveToastCopy, runLimited, senderResultCopy, summarizeMoves, type CopyDescriptor, type MoveSummary, type MoveTarget } from '#lib/promotions/move-utils'
import { dispatchMessagesChanged } from '#lib/messages/change-events'
import type { TranslationKey } from '#lib/i18n/types'
import { authFetch } from '~/utils/auth-client'
import { clearMessageDetailCache } from '~/utils/messages/detail-cache'

/** Conversation rows move one request per message; four at a time keeps a long thread from flooding the Worker. */
const MOVE_CONCURRENCY = 4
/** Long enough to reach with the keyboard (WCAG 2.2.1). */
const TOAST_DURATION_MS = 15_000
/** One toast at a time: a newer move replaces the previous one and its offer. */
const TOAST_ID = 'promotion-move'

type CategoryResult = { changed: number, remainingOlder: number }
type Tone = 'ok' | 'warn' | 'error'
type SenderRule = { mailboxId: string, senderAddress: string, target: MoveTarget }

export type PromotionMoveInput = {
  messageIds: string[]
  target: MoveTarget
  mailboxId: string | null | undefined
  /** The row's sender, for the "Always for ..." offer; null hides it. */
  senderAddress: string | null | undefined
}

async function readResult(response: Response): Promise<CategoryResult> {
  const data = await response.json().catch(() => null) as (Partial<CategoryResult> & { error?: string }) | null
  if (!response.ok) throw new Error(data?.error ?? `Request failed (${response.status})`)
  return { changed: Number(data?.changed) || 0, remainingOlder: Number(data?.remainingOlder) || 0 }
}

async function patchCategory(messageId: string, target: MoveTarget): Promise<CategoryResult> {
  return readResult(await authFetch(`/api/messages/${messageId}/category`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category: target }),
  }))
}

/** Lists and counts are refetched, never patched: the server decides which folder a message belongs to. */
function refreshMessages() {
  clearMessageDetailCache()
  dispatchMessagesChanged()
}

const TONE_COLOR = { ok: 'neutral', warn: 'warning', error: 'error' } as const

export function usePromotionMove() {
  const { t } = useLanguage()
  const toast = useToast()
  const text = (copy: CopyDescriptor) => t(copy.key as TranslationKey, copy.vars)

  // The move's result stays on screen while the sender rule is being saved.
  let lastCopy: CopyDescriptor = { key: 'promotions.move.failed' }

  function show(copy: CopyDescriptor, tone: Tone, rule?: SenderRule, working = false) {
    lastCopy = copy
    const entry = {
      id: TOAST_ID,
      title: text(copy),
      color: TONE_COLOR[tone],
      icon: tone === 'ok' ? 'i-lucide-check' : 'i-lucide-circle-alert',
      duration: TOAST_DURATION_MS,
      actions: rule
        ? [{
            label: t('promotions.always.button', { sender: rule.senderAddress }),
            'aria-label': t(rule.target === 'inbox' ? 'promotions.always.labelInbox' : 'promotions.always.labelPromotions', { sender: rule.senderAddress }),
            color: 'neutral' as const,
            variant: 'outline' as const,
            loading: working,
            closeOnClick: false,
            onClick: () => {
              if (!working) void applyAlwaysForSender(rule)
            },
          }]
        : undefined,
    }
    if (toast.toasts.value.some(item => item.id === TOAST_ID)) toast.update(TOAST_ID, entry)
    else toast.add(entry)
  }

  /** PUT the sender rule, then report the bounded re-file ("Moved N; M older were left"). */
  async function applyAlwaysForSender(rule: SenderRule) {
    show(lastCopy, 'ok', rule, true)
    try {
      const result = await readResult(await authFetch('/api/subscriptions/preference', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mailboxId: rule.mailboxId, senderAddress: rule.senderAddress, category: rule.target }),
      }))
      dispatchMessagesChanged()
      show(senderResultCopy(result), 'ok')
    }
    catch {
      show({ key: 'promotions.always.failed' }, 'error', rule)
    }
  }

  /** Moves every message of a row, says what happened, and offers a per-sender rule after a clean move. */
  async function moveMessagesToCategory(input: PromotionMoveInput): Promise<MoveSummary> {
    const results = await runLimited(input.messageIds, MOVE_CONCURRENCY, id => patchCategory(id, input.target))
    const summary = summarizeMoves(results)
    if (summary.moved > 0) refreshMessages()
    const rule = input.mailboxId && input.senderAddress && canOfferAlways(summary, input.senderAddress)
      ? { mailboxId: input.mailboxId, senderAddress: input.senderAddress, target: input.target }
      : undefined
    show(moveToastCopy(input.target, summary), summary.moved === 0 ? 'error' : summary.failed > 0 ? 'warn' : 'ok', rule)
    return summary
  }

  return { moveMessagesToCategory }
}

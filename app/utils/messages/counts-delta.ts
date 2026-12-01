// Ported from upstream's src/hooks/counts-delta-utils.ts.
import type { MessageCounts, MessageCountsDelta } from '~/types/messages'

const zero = () => ({ total: 0, unread: 0 })

/** Applies a one-shot unread delta to the folders it names. Returns the same object when nothing changes. */
export function applyCountsDelta(counts: MessageCounts, delta: MessageCountsDelta): MessageCounts {
  const inbox = delta.inboxUnreadDelta ?? 0
  const promotions = delta.promotionsUnreadDelta ?? 0
  if (!inbox && !promotions) return counts
  const folders = { ...counts.folders }
  if (inbox) folders.inbox = { ...folders.inbox, unread: Math.max(0, folders.inbox.unread + inbox) }
  if (promotions) {
    const current = folders.promotions ?? zero()
    folders.promotions = { ...current, unread: Math.max(0, current.unread + promotions) }
  }
  return { ...counts, folders }
}

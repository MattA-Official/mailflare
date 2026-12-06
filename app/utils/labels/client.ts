// Conversation labels from the app. Ported from legacy/src/lib/labels/client.ts; the React hook is a
// Vue composable here.
import type { MaybeRefOrGetter } from 'vue'
import { useEventListener } from '@vueuse/core'
import type { LabelChip } from '#lib/labels/types'
import { FOLDERS_CHANGED_EVENT, invalidateFolderCache } from '~/utils/folders/client'

const MESSAGES_CHANGED = 'mailflare:messages-changed'

async function readError(response: Response, fallback: string) {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null
  return typeof body?.error === 'string' ? body.error : fallback
}

/** Puts a label on the conversation of `messageId` or takes it off. The mail stays where it is. */
export async function setConversationLabel(messageId: string, labelId: string, applied: boolean): Promise<LabelChip[]> {
  const response = await authFetch(`/api/messages/${encodeURIComponent(messageId)}/labels`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ labelId, applied }),
  })
  if (!response.ok) throw new Error(await readError(response, 'Unable to change the label'))
  const { labels } = (await response.json()) as { labels: LabelChip[] }
  window.dispatchEvent(new Event(MESSAGES_CHANGED))
  return labels
}

export async function getConversationLabels(messageId: string): Promise<LabelChip[]> {
  const response = await authFetch(`/api/messages/${encodeURIComponent(messageId)}/labels`, { cache: 'no-store' })
  if (!response.ok) return []
  const { labels } = (await response.json()) as { labels?: LabelChip[] }
  return labels ?? []
}

/** Deletes a label. Full access is required; it comes off every conversation. */
export async function deleteLabel(labelId: string): Promise<void> {
  const response = await authFetch(`/api/folders?id=${encodeURIComponent(labelId)}`, { method: 'DELETE' })
  if (!response.ok) throw new Error(await readError(response, 'Unable to delete the label'))
  invalidateFolderCache()
  window.dispatchEvent(new Event(FOLDERS_CHANGED_EVENT))
  window.dispatchEvent(new Event(MESSAGES_CHANGED))
}

/** The labels on a conversation, reloaded when one is applied, removed or deleted. */
export function useConversationLabels(messageId: MaybeRefOrGetter<string>, enabled: MaybeRefOrGetter<boolean> = true) {
  const labels = ref<LabelChip[]>([])
  let generation = 0
  function load() {
    if (!toValue(enabled)) return
    const current = ++generation
    getConversationLabels(toValue(messageId))
      .then((next) => {
        if (current === generation) labels.value = next
      })
      .catch(() => {})
  }
  watch(() => [toValue(messageId), toValue(enabled)] as const, () => {
    labels.value = []
    load()
  }, { immediate: true })
  if (import.meta.client) {
    useEventListener(window, MESSAGES_CHANGED, load)
    useEventListener(window, FOLDERS_CHANGED_EVENT, load)
  }
  return labels
}

// What the user switched on for the unified inbox menu. Ported from upstream's plugin-email-unified-inbox
// src/components/use-choice.ts. `shown` is the inboxes among the account's (null while loading), `sections` the
// combined views (null: all of them).
import { useEventListener } from '@vueuse/core'
import type { MailboxOption } from '~/composables/useSelectedMailbox'

const URL = '/api/plugins/email-unified-inbox/choice'
const CHANGED = 'mailflare:unified-choice-changed'

/** `null` in either field: never chosen. */
type Choice = { ids: string[] | null, sections: string[] | null }

export function useUnifiedInboxChoice(mailboxes: Ref<MailboxOption[]>) {
  const choice = ref<Choice | undefined>(undefined)
  const failed = ref(false)

  async function load() {
    try {
      choice.value = await api<Choice>(URL)
    } catch {
      choice.value = { ids: null, sections: null }
    }
  }
  if (import.meta.client) {
    void load()
    useEventListener(window, CHANGED, () => void load())
  }

  const shown = computed(() => {
    if (choice.value === undefined) return null
    // Fork: nothing chosen (or none of the chosen left) means every inbox; upstream falls back to the primary one.
    const picked = mailboxes.value.filter(mailbox => choice.value?.ids?.includes(mailbox.id))
    return picked.length ? picked : mailboxes.value
  })

  async function save(patch: { ids?: string[], sections?: string[] }) {
    failed.value = false
    // Shown at once, so a second switch builds on the first.
    if (choice.value) choice.value = { ...choice.value, ...patch }
    try {
      await api(URL, { method: 'PUT', body: patch })
    } catch {
      failed.value = true
      void load()
      return
    }
    window.dispatchEvent(new Event(CHANGED))
    // Lists and counts over all inboxes now load another set.
    if (patch.ids) window.dispatchEvent(new Event('mailflare:messages-changed'))
  }

  return {
    shown,
    sections: computed(() => choice.value?.sections ?? null),
    ready: computed(() => choice.value !== undefined),
    failed,
    save,
  }
}

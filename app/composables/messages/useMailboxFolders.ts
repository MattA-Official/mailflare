// A mailbox's user-created folders, for "Move to". Ported from use-mailbox-folders.ts.
import type { MaybeRefOrGetter } from 'vue'
import type { CustomFolderSummary } from '~/utils/messages/types'
import { useEventListener } from '@vueuse/core'
import { FOLDERS_CHANGED_EVENT, getMailboxFolders } from '~/utils/folders/client'

export function useMailboxFolders(mailboxId: MaybeRefOrGetter<string | undefined | null>) {
  const folders = shallowRef<CustomFolderSummary[]>([])
  let generation = 0
  function load(id: string | undefined | null) {
    const current = ++generation
    if (!id) return
    getMailboxFolders<{ folders?: CustomFolderSummary[] }>(id)
      .then((data) => {
        if (current === generation) folders.value = data.folders ?? []
      })
      .catch(() => undefined)
  }
  watch(() => toValue(mailboxId), (id) => {
    folders.value = []
    load(id)
  }, { immediate: true })
  // A label created or deleted elsewhere (the labels dialog) shows up here too.
  if (import.meta.client) useEventListener(window, FOLDERS_CHANGED_EVENT, () => load(toValue(mailboxId)))
  return folders
}

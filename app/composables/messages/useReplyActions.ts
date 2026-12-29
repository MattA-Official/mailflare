// Reply, reply all and forward for the open message, shared by the reader's reply bar and its `r` shortcut.
// Ported from upstream's app-email src/system/components/message-actions/use-reply-actions.ts; the fork still
// creates the draft before opening the composer (upstream's prepareReplyDraft is in the UI backlog).
import type { MaybeRefOrGetter } from 'vue'
import type { Message, MessageDirection } from '~/types/messages'
import { createForwardDraft, createReplyDraft, getReplyRecipients, getReplyThreading, hasAdditionalRecipients } from '~/utils/messages/message-actions-utils'
import type { ReplyableMessage, ReplyMode } from '~/utils/messages/types'

export type ReplyActionsInput = {
  mailboxId: string | null
  senderAddress: string
  direction: MessageDirection
  subject?: string | null
  bodyText?: string | null
  bodyHtml?: string | null
  ownAddress?: string | null
  ownAddresses?: string[]
  message?: ReplyableMessage
  messageMeta?: Pick<Message, 'id' | 'subject' | 'createdAt'>
}

export function useReplyActions(input: MaybeRefOrGetter<ReplyActionsInput>) {
  const { t } = useLanguage()
  const { openDraftComposer } = useCompose()
  const pending = ref(false)
  const error = ref<string | null>(null)
  const current = computed(() => toValue(input))

  const replyable = computed<ReplyableMessage>(() => current.value.message ?? {
    direction: current.value.direction,
    fromAddr: current.value.senderAddress,
    toAddr: '',
    ccAddr: null,
    replyTo: null,
    providerMessageId: null,
    references: null,
    threadId: null,
  })
  const canReplyAll = computed(() => hasAdditionalRecipients(replyable.value, current.value.ownAddresses ?? []))
  const canForward = computed(() => !!current.value.message && !!current.value.messageMeta)

  async function run(create: () => Promise<string>, fallbackKey: 'message.error.reply' | 'message.error.forward') {
    if (pending.value) return
    pending.value = true
    error.value = null
    try {
      openDraftComposer(await create())
    }
    catch (cause) {
      error.value = cause instanceof Error ? cause.message : t(fallbackKey)
    }
    finally {
      pending.value = false
    }
  }

  function handleReply(mode: ReplyMode) {
    const value = current.value
    return run(() => createReplyDraft({
      mailboxId: value.mailboxId,
      senderAddress: value.senderAddress,
      ownAddress: value.ownAddress,
      subject: value.subject,
      bodyText: value.bodyText,
      bodyHtml: value.bodyHtml,
      sentAt: value.messageMeta?.createdAt,
      recipients: getReplyRecipients(replyable.value, value.ownAddresses ?? [], mode),
      threading: getReplyThreading(replyable.value),
    }), 'message.error.reply')
  }

  function handleForward() {
    const value = current.value
    if (!value.message || !value.messageMeta) return Promise.resolve()
    return run(() => createForwardDraft({
      mailboxId: value.mailboxId,
      ownAddress: value.ownAddress,
      message: { ...value.message!, ...value.messageMeta! },
      bodyText: value.bodyText,
      bodyHtml: value.bodyHtml,
    }), 'message.error.forward')
  }

  return { handleReply, handleForward, canReplyAll, canForward, pending, error }
}

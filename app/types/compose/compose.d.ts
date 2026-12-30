export interface ComposeStoredAttachment {
  id: string
  filename: string
  size: number
  type: string
  disposition: 'attachment' | 'inline'
}

export interface ComposeDraft {
  id: string
  mailboxId: string | null
  fromAddr: string
  toAddr: string
  ccAddr?: string | null
  bccAddr?: string | null
  subject: string | null
  textBody: string | null
  htmlBody: string | null
  inReplyTo?: string | null
  references?: string | null
  threadId?: string | null
  /** Files already stored on the draft, e.g. carried over by Forward. */
  attachments?: ComposeStoredAttachment[]
  agent?: { revision: number, origin: 'chat' | 'auto' | 'mcp', scheduledAt: string | null } | null
}

/** A reply or forward the composer shows at once, while its draft is still being saved (upstream 324ca78c). */
export interface ComposePreparedDraft {
  key: string
  draft: ComposeDraft
  /** Resolves to the saved draft's id. */
  created: Promise<string>
  /** A forward's files are copied by the server, so it cannot be sent without the saved draft. */
  needsServerDraft: boolean
}

/** Headers a reply draft carries so the sent message joins its conversation. */
export interface ComposeThreading {
  inReplyTo: string | null
  references: string | null
  threadId: string | null
}

export interface DraftResponse {
  draft?: ComposeDraft
  error?: string
}

export interface ComposeAttachment {
  id: string
  file: File
}

export interface ComposeAttachmentPolicy {
  maxMb: number
  /** Files above this use the R2 multipart upload instead of one form-data request. */
  multipartThresholdBytes: number
  /** Encoded message size (MB) up to which files stay attached; the rest go as download cards. */
  directMb?: number
  /** Larger raw files cannot fit a provider's encoded message budget and go as download cards. */
  mimeBudgetBytes: number
}

export interface ComposeTemplate {
  id: string
  subject: string | null
  htmlBody: string | null
  textBody: string | null
}

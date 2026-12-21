// Ported from legacy/src/components/agent/utils.ts. Pure helpers for the assistant panel.
import type { Translator } from '#lib/i18n/utils'
import type { AgentActionProposal, AgentDraftAction, AgentEmailReference, AgentEvent, AgentMessage, AgentTurn, QueuedAgentMessage } from '~/types/agent/agent'

export function enqueueAgentMessage(messages: QueuedAgentMessage[], text: string): QueuedAgentMessage[] {
  return [...messages, { id: crypto.randomUUID(), text: text.trim() }]
}

export function removeQueuedAgentMessage(messages: QueuedAgentMessage[], id: string): QueuedAgentMessage[] {
  return messages.filter(item => item.id !== id)
}

export function editQueuedAgentMessage(messages: QueuedAgentMessage[], id: string, text: string): QueuedAgentMessage[] {
  return messages.map(item => item.id === id ? { ...item, text: text.trim() } : item)
}

export function steerQueuedAgentMessage(messages: QueuedAgentMessage[], id: string): QueuedAgentMessage[] {
  const selected = messages.find(item => item.id === id)
  return selected ? [selected, ...messages.filter(item => item.id !== id)] : messages
}

/** Reads the chat endpoint's newline-delimited JSON stream. */
export async function consumeAgentStream(response: Response, onEvent: (event: AgentEvent) => void) {
  if (!response.body) throw new Error('Assistant stream is unavailable')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    pending += decoder.decode(value, { stream: true })
    const lines = pending.split('\n')
    pending = lines.pop() ?? ''
    for (const line of lines) if (line.trim()) onEvent(JSON.parse(line) as AgentEvent)
  }
  if (pending.trim()) onEvent(JSON.parse(pending) as AgentEvent)
}

export function draftFromToolResult(result: unknown): { draftId: string, revision: number } | null {
  if (!result || typeof result !== 'object') return null
  const value = result as { draftId?: unknown, revision?: unknown, status?: unknown }
  return value.status !== 'sent' && typeof value.draftId === 'string' && typeof value.revision === 'number' ? { draftId: value.draftId, revision: value.revision } : null
}

export function draftFromToolContent(content: string) {
  if (!content.startsWith('{')) return null
  try {
    return draftFromToolResult(JSON.parse(content))
  } catch {
    return null
  }
}

export function uniqueAgentDraftActions(messages: AgentMessage[]): AgentDraftAction[] {
  const byDraft = new Map<string, AgentDraftAction>()
  for (const item of messages) {
    if (item.role !== 'tool' || item.toolState === 'running' || item.toolState === 'failed') continue
    const result = parseAgentToolContent(item.content)
    if (result?.status === 'sent' && typeof result.draftId === 'string') {
      byDraft.delete(result.draftId)
      continue
    }
    const draft = result ? draftFromToolResult(result) : null
    if (!result || !draft) continue
    const current = byDraft.get(draft.draftId)
    if (current && draft.revision < current.revision) continue
    const scheduledAt = Object.prototype.hasOwnProperty.call(result, 'scheduledAt')
      ? (typeof result.scheduledAt === 'string' && result.scheduledAt ? result.scheduledAt : null)
      : (current?.scheduledAt ?? null)
    byDraft.set(draft.draftId, { messageId: item.id, draftId: draft.draftId, revision: draft.revision, scheduledAt })
  }
  return [...byDraft.values()]
}

export function markAgentDraftSent(messages: AgentMessage[], draftId: string): AgentMessage[] {
  return messages.map((item) => {
    if (item.role !== 'tool') return item
    const result = parseAgentToolContent(item.content)
    return result?.draftId === draftId ? { ...item, content: JSON.stringify({ ...result, status: 'sent' }) } : item
  })
}

export function readAgentConversationId(mailboxId: string): string | null {
  try {
    return localStorage.getItem(`mailflare-assistant-conversation:${mailboxId}`)
  } catch {
    return null
  }
}

export function saveAgentConversationId(mailboxId: string, conversationId: string | null) {
  try {
    const key = `mailflare-assistant-conversation:${mailboxId}`
    if (conversationId) localStorage.setItem(key, conversationId)
    else localStorage.removeItem(key)
  } catch { /* Storage is optional. */ }
}

export function isAgentScrollAtBottom(container: HTMLElement): boolean {
  return container.scrollHeight - container.scrollTop - container.clientHeight <= 2
}

export function appendAgentReasoning(messages: AgentMessage[], assistantId: string, text: string, reclassify = false): AgentMessage[] {
  const reasoningId = `${assistantId}:reasoning`
  const existing = messages.some(item => item.id === reasoningId)
  const updated = messages.map((item) => {
    if (item.id === reasoningId) return { ...item, content: item.content + text }
    if (reclassify && item.id === assistantId && item.content.endsWith(text)) return { ...item, content: item.content.slice(0, -text.length) }
    return item
  })
  return existing ? updated : [...updated, { id: reasoningId, role: 'reasoning', content: text }]
}

export function normalizeAgentHistory(messages: AgentMessage[]): AgentMessage[] {
  return messages.map(item => item.role === 'tool' && item.toolName === '__reasoning__' ? { ...item, role: 'reasoning' as const } : item.role === 'tool' ? { ...item, recordId: item.id } : item)
}

export function groupAgentMessages(messages: AgentMessage[]): AgentTurn[] {
  const turns: AgentTurn[] = []
  for (const item of messages) {
    if (item.role === 'user' || !turns.length) turns.push({ id: item.id, user: null, assistant: null, activity: [], durationMs: null, running: false })
    const turn = turns[turns.length - 1]!
    if (item.role === 'user') turn.user = item
    // A reply resumed after an approval adds to the one before it.
    else if (item.role === 'assistant' || item.role === 'system') turn.assistant = turn.assistant ? { ...item, content: [turn.assistant.content, item.content].filter(Boolean).join('\n\n') } : item
    else turn.activity.push(item)
  }
  for (const turn of turns) {
    turn.running = !!turn.assistant?.pending
    if (typeof turn.assistant?.durationMs === 'number') turn.durationMs = turn.assistant.durationMs
    else if (turn.user?.createdAt && turn.assistant?.createdAt) {
      const duration = Date.parse(turn.assistant.createdAt) - Date.parse(turn.user.createdAt)
      if (Number.isFinite(duration) && duration >= 0) turn.durationMs = duration
    }
  }
  return turns
}

/** Drops Markdown tables from a reply, for when the same rows are already shown as a card (upstream 100369d). */
export function stripMarkdownTables(content: string): string {
  const isRow = (line: string) => /^\s*\|.*\|\s*$/.test(line)
  return content.split('\n').filter(line => !isRow(line)).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** "Just now" within a minute, then minutes, hours, and after a day the full stamp the tooltip always shows. */
export function agentChatTime(iso: string | undefined, now = Date.now()): { kind: 'now' | 'minutes' | 'hours' | 'date', n?: number, full: string } | null {
  if (!iso) return null
  const date = new Date(iso)
  const time = date.getTime()
  if (Number.isNaN(time)) return null
  const full = `${new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }).format(date)} ${new Intl.DateTimeFormat('en-US', { month: 'short' }).format(date)}, ${String(date.getDate()).padStart(2, '0')} ${date.getFullYear()}`
  const seconds = Math.max(0, Math.floor((now - time) / 1000))
  if (seconds < 60) return { kind: 'now', full }
  if (seconds < 3_600) return { kind: 'minutes', n: Math.floor(seconds / 60), full }
  if (seconds < 86_400) return { kind: 'hours', n: Math.floor(seconds / 3_600), full }
  return { kind: 'date', full }
}

export function formatAgentDuration(durationMs: number): string {
  if (durationMs < 1_000) return '<1s'
  const seconds = Math.round(durationMs / 1_000)
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`
}

export const AGENT_CHANGE_TOOL_NAMES = ['star_emails', 'snooze_emails', 'move_to_folder', 'set_follow_up', 'create_inbox_rule', 'unsubscribe_sender', 'save_template', 'add_note', 'disable_accounts', 'create_accounts'] as const

export function isAgentChangeAction(action: string): action is typeof AGENT_CHANGE_TOOL_NAMES[number] {
  return (AGENT_CHANGE_TOOL_NAMES as readonly string[]).includes(action)
}

export const AGENT_TOOL_NAMES = [
  'list_emails', 'get_current_email', 'list_templates', 'get_template', 'read_file', 'propose_emails', 'read_attachment', 'search_contacts', 'list_folders', 'list_follow_ups', 'search_docs', 'list_accounts', ...AGENT_CHANGE_TOOL_NAMES, 'mcp_list_servers', 'mcp_list_tools', 'mcp_call_tool', 'get_email', 'get_thread', 'search_emails', 'draft_email', 'draft_reply', 'mark_email_read', 'move_email', 'move_emails',
  'discard_draft', 'get_schedule', 'search_events', 'get_event', 'create_event', 'update_events', 'delete_events', 'find_free_time', 'get_calendars',
] as const

type AgentToolName = typeof AGENT_TOOL_NAMES[number]

function agentToolText(name: string | null | undefined, part: 'running' | 'completed' | 'description', t: Translator): string | null {
  return (AGENT_TOOL_NAMES as readonly string[]).includes(name ?? '') ? t(`agent.tool.${name as AgentToolName}.${part}`) : null
}

export function activeAgentTool(messages: AgentMessage[]): AgentMessage | null {
  for (let index = messages.length - 1; index >= 0; index--) {
    const item = messages[index]!
    if (item.role === 'user') break
    if (item.role === 'tool' && item.toolState === 'running') return item
  }
  return null
}

export function activeAgentToolLabel(name: string | null | undefined, t: Translator): string {
  return agentToolText(name, 'running', t) ?? t('agent.tool.using')
}

export function agentEmailHref(email: Pick<AgentEmailReference, 'id' | 'status' | 'url'>): string {
  if (email.url?.startsWith('/') && !email.url.startsWith('//')) return email.url
  const folder = email.status === 'sent' || email.status === 'archived' || email.status === 'trash' || email.status === 'spam' || email.status === 'draft' ? email.status === 'draft' ? 'drafts' : email.status : 'inbox'
  return `/${folder}/${encodeURIComponent(email.id)}`
}

export function agentDraftIdFromHref(href: string | null | undefined): string | null {
  const match = /^\/drafts\/([^/?#]+)\/?(?:[?#].*)?$/.exec(href ?? '')
  if (!match) return null
  try {
    return decodeURIComponent(match[1]!)
  } catch {
    return null
  }
}

export function agentDraftIdForEmail(email: Pick<AgentEmailReference, 'id' | 'status' | 'url'>): string | null {
  return email.status === 'draft' ? email.id : agentDraftIdFromHref(email.url)
}

/** Where an email reference links: its draft editor, or the folder it sits in. */
export function agentEmailLinkHref(email: Pick<AgentEmailReference, 'id' | 'status' | 'url'>): string {
  const draftId = agentDraftIdForEmail(email)
  return draftId ? `/drafts/${encodeURIComponent(draftId)}` : agentEmailHref(email)
}

export function parseAgentToolContent(content: string): Record<string, unknown> | null {
  if (!content.startsWith('{')) return null
  try {
    const result: unknown = JSON.parse(content)
    return result && typeof result === 'object' && !Array.isArray(result) ? result as Record<string, unknown> : null
  } catch {
    return null
  }
}

export function agentActionProposal(content: string): AgentActionProposal | null {
  const value = parseAgentToolContent(content)
  return value && (value.action === 'move_email' || value.action === 'move_emails' || value.action === 'mark_email_read' || value.action === 'discard_draft' || value.action === 'edit_draft' || value.action === 'mcp_call_tool' || isAgentChangeAction(String(value.action))) && (value.status === 'pending_approval' || value.status === 'processing' || value.status === 'approved' || value.status === 'denied' || value.status === 'failed') ? value as AgentActionProposal : null
}

export function agentToolLabel(name: string | null | undefined, state: AgentMessage['toolState'], content: string, t: Translator, detail?: string): { label: string, description: string } {
  const display = baseToolLabel(name, state, content, t)
  if ((name === 'get_template' || name === 'read_file' || name === 'propose_emails') && state !== 'failed') {
    const about = detail ?? agentToolDetail(name, parseAgentToolContent(content))
    return { ...display, label: about ? `${display.label} — ${about}` : display.label }
  }
  if (!name?.startsWith('mcp_')) return display
  const result = parseAgentToolContent(content)
  const label = result?.status === 'pending_approval' ? t('agent.mcp.waiting') : result?.status === 'denied' ? t('agent.mcp.declined') : state === 'failed' || result?.status === 'failed' ? t('agent.mcp.failed', { step: display.label }) : display.label
  return { ...display, label: detail ? `${label} — ${detail}` : label }
}

/** What a step was about, from its stored result: a template title, a file name or the number of emails. */
function agentToolDetail(name: string, result: Record<string, unknown> | null): string | undefined {
  if (name === 'propose_emails') return Array.isArray(result?.items) ? String(result.items.length) : undefined
  const about = name === 'get_template' ? result?.title : result?.file
  return typeof about === 'string' ? about : undefined
}

function baseToolLabel(name: string | null | undefined, state: AgentMessage['toolState'], content: string, t: Translator): { label: string, description: string } {
  const fallback = (name ?? 'Tool').replace(/_/g, ' ')
  const description = agentToolText(name, 'description', t)
  if (description === null) return { label: fallback.charAt(0).toUpperCase() + fallback.slice(1), description: t('agent.tool.fallbackDescription') }
  if (state === 'running') return { label: agentToolText(name, 'running', t)!, description }
  const result = parseAgentToolContent(content)
  if (isAgentChangeAction(name ?? '') && result?.status === 'pending_approval') return { label: t('agent.action.waiting'), description }
  const emails = Array.isArray(result?.emails) ? result.emails.length : typeof result?.id === 'string' || typeof result?.emailId === 'string' ? 1 : null
  if ((name === 'search_emails' || name === 'list_emails') && emails !== null) return { label: t(name === 'search_emails' ? 'agent.tool.searchedCount' : 'agent.tool.listedCount', { count: emails }), description }
  if (name === 'get_thread' && emails !== null) return { label: t('agent.tool.threadCount', { count: emails }), description }
  if ((name === 'move_emails' || name === 'move_email') && emails !== null) return { label: t(result?.status === 'approved' ? 'agent.tool.movedCount' : 'agent.tool.preparedCount', { count: emails }), description }
  if (result?.status === 'confirmation_required') return { label: t('agent.calendarReview.title'), description }
  return { label: agentToolText(name, 'completed', t)!, description }
}

/** Email references in a tool result: an `emails` list, or the result itself when it is one email. */
export function agentEmailReferences(value: Record<string, unknown>): AgentEmailReference[] {
  if (Array.isArray(value.emails)) return value.emails.filter((item): item is AgentEmailReference => !!item && typeof item === 'object' && typeof item.id === 'string')
  if (typeof value.id === 'string' && typeof value.subject === 'string') return [value as AgentEmailReference]
  return []
}

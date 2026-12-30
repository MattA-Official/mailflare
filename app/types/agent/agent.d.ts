import type { AgentChangeToolName } from '#lib/agent/types'
// Ported from legacy/src/components/agent/types.d.ts. React prop types are replaced by the
// components' own defineProps.
export type AgentEvent =
  | { type: 'conversation', conversationId: string }
  | { type: 'user', id: string }
  | { type: 'text', text: string }
  | { type: 'reasoning', text: string }
  | { type: 'reclassify', text: string }
  | { type: 'tool', id: string, name: string, state: 'running' | 'complete' | 'failed', result?: unknown, recordId?: string, detail?: string }
  | { type: 'error', message: string }
  | { type: 'done' }

export type AgentMessage = { id: string, role: 'user' | 'assistant' | 'system' | 'tool' | 'reasoning', content: string, toolName?: string | null, toolState?: 'running' | 'used' | 'failed', recordId?: string, createdAt?: string, durationMs?: number, pending?: boolean, detail?: string }
export type AgentEmailReference = { id: string, subject?: string | null, status?: string, from?: string, snippet?: string, url?: string }
export type AgentActionProposal = { action: 'move_email' | 'move_emails' | 'mark_email_read' | 'discard_draft' | 'edit_draft' | 'mcp_call_tool' | AgentChangeToolName, input?: Record<string, unknown>, link?: string, server?: string, tool?: string, saved?: boolean, changes?: Record<string, unknown>, status: 'pending_approval' | 'processing' | 'approved' | 'denied' | 'failed', emailId?: string, emailIds?: string[], destination?: string, read?: boolean, draftId?: string, expectedRevision?: number, emails?: AgentEmailReference[] }
export type AgentTurn = { id: string, user: AgentMessage | null, assistant: AgentMessage | null, activity: AgentMessage[], durationMs: number | null, running: boolean }
export type AgentDraftAction = { messageId: string, draftId: string, revision: number, scheduledAt: string | null }

export type AgentSettings = { mailboxId: string, enabled: boolean, modelId: string | null, autoDraftEnabled: boolean, reviewerUserId: string | null, instructions: string, dailyLimit: number }

export type QueuedAgentMessage = { id: string, text: string }

export type AgentPanelView = 'chat' | 'settings'
export type AgentConversation = { id: string, title: string }
export type AgentJob = { id: string, status: string, reason: string | null, draftId: string | null, sourceMessageId: string }
export type AgentProvider = { kind: string, model: string }
export type AgentSettingsResponse = { settings: AgentSettings, models: string[], canManage: boolean, canConfigureProvider: boolean, providerConfigured: boolean, provider: AgentProvider | null, autoReplyEnabled: boolean, reviewers: { id: string, name: string, email: string }[] }
export type AgentConversationsResponse = { conversations: AgentConversation[] }
export type AgentJobsResponse = { jobs: AgentJob[] }
export type AgentHistoryResponse = { messages: AgentMessage[] }
export type AgentErrorResponse = { error?: string }
export type AssistantAvailabilityResponse = { enabled: boolean }

// Settings -> Access -> MCP credentials: the requests and the browser's "always save" choice.
// Ported from upstream's src/components/settings/mcp-credentials-utils.ts and mcp-preferences-utils.ts.
import type { McpCredentialList, McpServerInput } from '#lib/agent/mcp/types'
import { authFetch } from '~/utils/auth-client'
import { confirmDestructive } from '~/utils/confirm-dialog'

type ErrorBody = { error?: string, code?: string }
type Translate = (key: 'mcp.plaintextTitle' | 'mcp.plaintextMessage' | 'mcp.plaintextConfirm' | 'mcp.saveFailed') => string

async function post(server: McpServerInput, allowPlaintext: boolean, id?: string) {
  const response = await authFetch('/api/agent/mcp-credentials', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ server, allowPlaintext, id }) })
  return { ok: response.ok, body: await response.json().catch(() => ({})) as ErrorBody }
}

/** Saves a server, warning first when its token would be stored unencrypted. `false` means the user declined. */
export async function saveMcpServer(server: McpServerInput, t: Translate, id?: string): Promise<boolean> {
  let result = await post(server, false, id)
  if (!result.ok && result.body.code === 'PLAINTEXT_SECRET') {
    if (!await confirmDestructive({ title: t('mcp.plaintextTitle'), message: t('mcp.plaintextMessage'), confirmLabel: t('mcp.plaintextConfirm') })) return false
    result = await post(server, true, id)
  }
  if (!result.ok) throw new Error(result.body.error || t('mcp.saveFailed'))
  return true
}

export async function loadMcpCredentials(): Promise<McpCredentialList> {
  const response = await authFetch('/api/agent/mcp-credentials')
  if (!response.ok) throw new Error('Could not load MCP credentials')
  return response.json() as Promise<McpCredentialList>
}

export async function mcpCredentialRequest(id: string, method: 'PATCH' | 'DELETE', fallback: string): Promise<void> {
  const response = await authFetch(`/api/agent/mcp-credentials/${encodeURIComponent(id)}`, { method })
  if (!response.ok) throw new Error((await response.json().catch(() => ({})) as ErrorBody).error || fallback)
}

/** The names of the tools a server offers, using the stored token when `id` is given and no new one is typed. */
export async function testMcpServer(server: McpServerInput, fallback: string, id?: string): Promise<string[]> {
  const response = await authFetch('/api/agent/mcp-credentials/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ server, id }) })
  const body = await response.json().catch(() => ({})) as ErrorBody & { tools?: string[] }
  if (!response.ok || !body.tools) throw new Error(body.error || fallback)
  return body.tools
}

const ALWAYS_SAVE_KEY = 'mailflare-mcp-always-save'

/** Save servers pasted into the chat without asking. A choice of this browser, off until the user turns it on. */
export function readAlwaysSaveMcp(): boolean {
  try {
    return localStorage.getItem(ALWAYS_SAVE_KEY) === '1'
  }
  catch {
    return false
  }
}

export function writeAlwaysSaveMcp(value: boolean) {
  try {
    if (value) localStorage.setItem(ALWAYS_SAVE_KEY, '1')
    else localStorage.removeItem(ALWAYS_SAVE_KEY)
  }
  catch {
    // Storage is optional.
  }
}

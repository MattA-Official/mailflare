// Single sign-on on the accounts page. Ported from upstream src/app/(admin)/accounts/sso-setup-utils.ts,
// with the page's requests to /api/admin/sso-setup.

export type SsoInfo = { label: string, linkedUserIds: Set<string>, passwordLoginEnabled: boolean }
export type SetupLinkRow = { userId: string, email: string, link: string }
export type SetupEmailResult = { userId: string, email: string, status: 'sent' | 'no_recovery_email' | 'no_sender' | 'failed' }

/** What the SSO column shows for one account: a green check when linked, a warning when it cannot sign in, else nothing. */
export function ssoState(sso: SsoInfo | null, account: { id: string, deletedAt?: string | Date | null, disabled?: boolean | null }): 'linked' | 'locked_out' | 'none' {
  if (!sso || account.deletedAt || account.disabled) return 'none'
  if (sso.linkedUserIds.has(account.id)) return 'linked'
  return sso.passwordLoginEnabled ? 'none' : 'locked_out'
}

/** One line per account, for pasting into a message. */
export function linksAsText(rows: SetupLinkRow[]): string {
  return rows.map(row => `${row.email}: ${row.link}`).join('\n')
}

/** How many accounts got each outcome. */
export function countResults(results: Pick<SetupEmailResult, 'status'>[]): Record<SetupEmailResult['status'], number> {
  const counts = { sent: 0, no_recovery_email: 0, no_sender: 0, failed: 0 }
  for (const result of results) counts[result.status] += 1
  return counts
}

/** The single sign-on state for the accounts page, or null while it is off or cannot be read. */
export async function fetchSsoInfo(): Promise<SsoInfo | null> {
  try {
    const data = await api<{ enabled?: boolean, label?: string, passwordLoginEnabled?: boolean, linkedUserIds?: string[] }>('/api/admin/sso-setup')
    return data.enabled ? { label: data.label ?? 'SSO', linkedUserIds: new Set(data.linkedUserIds ?? []), passwordLoginEnabled: data.passwordLoginEnabled !== false } : null
  } catch {
    return null
  }
}

/** Mails the setup link to, or creates links for, the given accounts. */
export function requestSsoSetup(userIds: string[], mode: 'email' | 'link') {
  return api<{ results?: SetupEmailResult[], links?: SetupLinkRow[] }>('/api/admin/sso-setup', { method: 'POST', body: { userIds, mode } })
}

// Each app's number for the Launcher (`/api/apps/badges`). Ported from upstream's useBadges in
// packages/plugin-app-launcher/src/pages/launcher/page.tsx (0.6.0).

/** Asked for again when the window comes back, at most this often. */
export const BADGE_MIN_AGE_MS = 30_000

export async function fetchBadges(): Promise<Record<string, number>> {
  const data = await api<{ badges: Record<string, number> }>('/api/apps/badges')
  return data.badges
}

/** What the badge says: nothing for zero, the number up to 99, then 99+. */
export function badgeLabel(count: number | undefined): string | null {
  if (!count || count <= 0) return null
  return count > 99 ? '99+' : String(count)
}

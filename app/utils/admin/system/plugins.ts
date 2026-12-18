// Admin -> Plugins and Admin -> System. Ported from upstream's src/app/(admin)/plugins/utils.ts and
// src/app/(admin)/system/utils.ts (0.6.0). Not ported: downloading one app's data (per-app backup, phase 8),
// looking up newer versions and choosing a release (the fork deploys what is committed).
import type { PluginAction } from '#lib/plugins/admin'
import type { PluginOverview } from '#lib/plugins/list-types'
import type { SystemOverview } from '#lib/system/types'
import { api } from '~/utils/auth-client'

export type { PluginOverview, SystemOverview }
export type SystemItem = SystemOverview['items'][number]
export type PluginRow = PluginOverview['plugins'][number]
export type PluginDataSummary = { pluginId: string, tables: { table: string, exists: boolean, rows: number }[], blockedBy: string | null }

export function fetchPlugins() {
  return api<PluginOverview>('/api/admin/plugins')
}

export function changePlugin(input: { id: string, action: PluginAction, keepData?: boolean }) {
  return api<PluginOverview>('/api/admin/plugins', { method: 'POST', body: input })
}

/** "Remove data": drops the tables of an app that is switched off. Answers with the new plugin list. */
export async function removePluginData(id: string) {
  await api('/api/admin/plugins/data', { method: 'POST', body: { id } })
  return fetchPlugins()
}

/** The rows an app keeps; the remove screen only asks about data that is there. */
export function fetchPluginData(id: string) {
  return api<PluginDataSummary>(`/api/admin/plugins/data?id=${encodeURIComponent(id)}`)
}

export function fetchSystem() {
  return api<SystemOverview>('/api/admin/system')
}

export const STATUS_COLOR = { ok: 'success', warning: 'warning', missing: 'neutral' } as const

export const KIND_ORDER = ['app', 'feature', 'provider', 'database'] as const

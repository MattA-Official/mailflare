// Ported from upstream's src/components/activity/utils.ts (the switches part).
import type { TranslationKey } from '#lib/i18n/types'

export type ActivitySwitchItem = { type: string, label: string, description?: string, group: string, app?: string, on: boolean }
export type ActivitySwitchChange = Pick<ActivitySwitchItem, 'type' | 'on'>

const CORE_GROUPS = ['signins', 'security', 'accounts', 'admin', 'email', 'email_admin', 'assistant']

export async function fetchActivitySwitches(): Promise<ActivitySwitchItem[]> {
  return (await api<{ types?: ActivitySwitchItem[] }>('/api/activity/settings')).types ?? []
}

export async function saveActivitySwitch(change: ActivitySwitchChange): Promise<void> {
  await api('/api/activity/settings', { method: 'PUT', body: change })
}

export function activityGroupName(group: string, t: (key: TranslationKey) => string): string {
  return CORE_GROUPS.includes(group) ? t(`activity.group.${group}` as TranslationKey) : group
}

/** Items in their groups, in the order the groups first appear. */
export function groupActivitySwitches(items: ActivitySwitchItem[]): [string, ActivitySwitchItem[]][] {
  const groups = new Map<string, ActivitySwitchItem[]>()
  for (const item of items) groups.set(item.group, [...(groups.get(item.group) ?? []), item])
  return [...groups]
}

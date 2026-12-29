// The `?settings=` address of the settings modal. Ported from upstream's
// src/components/settings/settings-modal-utils.ts; `groups` is fork-only.
import type { LocationQuery, LocationQueryRaw } from 'vue-router'

export const SETTINGS_PARAM = 'settings'

const SECTIONS = ['appearance', 'inbox', 'account', 'credentials', 'notifications', 'import-export', 'mailboxes', 'groups', 'plugins'] as const
const ALIASES: Record<string, string> = {
  'security': 'credentials/password',
  'devices': 'credentials/devices',
  'api-keys': 'credentials/api-keys',
  'app-passwords': 'credentials/app-passwords',
  'mcp-credentials': 'credentials/mcp',
  'connections': 'credentials',
  'auto-reply': 'inbox',
  'rules': 'inbox/rules',
  'import': 'import-export',
  'export': 'import-export',
}

export type SettingsSection = (typeof SECTIONS)[number]

/** A value that arrives with its slashes still encoded (`credentials%2Fapi-keys`) reads the same as one without. */
function decodeSlashes(value: string): string {
  return value.replace(/%2F/gi, '/')
}

/** The current name of a `?settings=` value: an old section name becomes its new one (`security` -> `credentials/password`). */
export function canonicalSettingsValue(value: string): string {
  value = decodeSlashes(value)
  if (value === 'inbox/promotions') return 'inbox/subscriptions'
  if (value === 'inbox/notifications') return 'notifications'
  if (value === 'inbox/import-export') return 'import-export'
  if (value === 'credentials' || value === 'connections') return 'credentials/password'
  const [name = '', ...rest] = value.split('/').filter(Boolean)
  const moved = ALIASES[name]
  return moved && moved !== name ? [moved, ...rest].join('/') : value
}

/** Reads a `?settings=` value such as `inbox`, `credentials/api-keys` or `mailboxes/<id>`. Unknown values open Appearance. */
/** `detail` is whatever follows a sub page, such as `all/<mailbox id>` in `inbox/subscriptions/all/<mailbox id>`. */
export function parseSettingsParam(value: string): { section: SettingsSection, sub?: string, id?: string, detail?: string } {
  const [name = '', second, ...rest] = canonicalSettingsValue(value).split('/').filter(Boolean)
  const section = SECTIONS.find(item => item === name) ?? 'appearance'
  const withSub = section === 'credentials' || section === 'inbox'
  const withId = section === 'mailboxes' || section === 'groups' || section === 'plugins'
  return { section, sub: withSub ? second : undefined, id: withId ? second : undefined, detail: withSub && second && rest.length ? rest.join('/') : undefined }
}

/** The current page's query with the settings modal opened on `value`, or closed when it is null. */
export function settingsQuery(query: LocationQuery, value: string | null): LocationQueryRaw {
  const { [SETTINGS_PARAM]: _current, ...rest } = query
  return value === null ? rest : { ...rest, [SETTINGS_PARAM]: value }
}

/** The `?settings=` value an old `/settings/...` address stands for. */
export function legacySettingsValue(path: string): string {
  return canonicalSettingsValue(path.replace(/^\/settings\/?/, '').replace(/\/$/, '') || 'appearance')
}

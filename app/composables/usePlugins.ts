// The plugins this account's browser should show (`/api/plugins`): built and switched on. Ported from upstream's
// src/plugins/use-plugins.ts (0.6.0). Until the answer arrives no plugin counts as on, so a switched-off plugin's
// controls never flash in.
const usePluginsState = () => useState<string[] | null>('enabled-plugins', () => null)
const loading = () => appScoped('enabled-plugins', () => ({ inflight: null as Promise<void> | null }))

async function load() {
  const state = loading()
  state.inflight ??= api<{ enabled: string[] }>('/api/plugins')
    .then((data) => { usePluginsState().value = data.enabled })
    .catch(() => undefined)
    .finally(() => { state.inflight = null })
  return state.inflight
}

/** Forgets the answer, so plugin controls ask again (after an admin switched a plugin on or off). */
export function resetEnabledPlugins() {
  usePluginsState().value = null
  if (import.meta.client) void load()
}

export function usePlugins() {
  const enabled = usePluginsState()
  if (import.meta.client && enabled.value === null) void load()
  /** Whether the plugin is in the build and on; false while loading. */
  const isEnabled = (id: string) => !!enabled.value?.includes(id)
  return { enabled, isEnabled }
}

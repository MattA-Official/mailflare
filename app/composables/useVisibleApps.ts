// The apps this account can open (`/api/apps`): what the installation has on, narrowed by the account's own
// switches. Ported from upstream's src/plugins/use-visible-apps.ts (0.6.0). Until the answer arrives, every
// app counts as visible, so menus never flash empty.
type MenuApp = { id: string, href: string, labelKey: string, icon: string, menu: boolean, order: number }

const useVisibleAppsState = () => useState<MenuApp[] | null>('visible-apps', () => null)
const loading = () => appScoped('visible-apps', () => ({ inflight: null as Promise<void> | null }))

async function load() {
  const state = loading()
  state.inflight ??= api<{ apps: MenuApp[] }>('/api/apps')
    .then((data) => { useVisibleAppsState().value = data.apps })
    .catch(() => undefined)
    .finally(() => { state.inflight = null })
  return state.inflight
}

/** Forgets the answer, so menus ask again (after an admin switched an app on or off). */
export function resetVisibleApps() {
  useVisibleAppsState().value = null
  if (import.meta.client) void load()
}

export function useVisibleApps() {
  const apps = useVisibleAppsState()
  if (import.meta.client && apps.value === null) void load()
  /** Whether the app can be opened; true while the list is loading. */
  const isVisible = (id: string) => apps.value === null || apps.value.some(app => app.id === id)
  /** Whether the app is in the answer: false while loading, for an app a build may leave out (Calls). */
  const isListed = (id: string) => !!apps.value?.some(app => app.id === id)
  return { apps, isVisible, isListed }
}

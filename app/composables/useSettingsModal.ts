// The settings modal: opened by `?settings=` on whatever page is showing (upstream's SettingsModal). Pages that
// render inside it read where they are from the injected context, since the route is the page behind.
import type { InjectionKey, Ref } from 'vue'
import { SETTINGS_PARAM, settingsQuery } from '~/utils/settings/modal'

export type SettingsModalContext = { sub: Ref<string | undefined>, id: Ref<string | undefined>, detail: Ref<string | undefined> }
export const settingsModalKey: InjectionKey<SettingsModalContext> = Symbol('settings-modal')

/** Set while a page renders inside the settings modal; null on a page of its own. */
export function useSettingsModal(): SettingsModalContext | null {
  return inject(settingsModalKey, null)
}

/** Opens (or with null, closes) the settings modal over the current page. A tab change replaces the address. */
export function useOpenSettings() {
  const route = useRoute()
  const router = useRouter()
  return (value: string | null, { replace = false } = {}) => {
    const location = { path: route.path, query: settingsQuery(route.query, value), hash: route.hash }
    return replace || (value !== null && route.query[SETTINGS_PARAM] !== undefined) ? router.replace(location) : router.push(location)
  }
}

/** A link target that opens the modal on `value` over the current page. */
export function useSettingsLink() {
  const route = useRoute()
  return (value: string) => ({ path: route.path, query: settingsQuery(route.query, value), hash: route.hash })
}

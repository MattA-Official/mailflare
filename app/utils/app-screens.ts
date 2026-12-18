// Fork-only. The screens an app package offers to the rest of the app (upstream's `pages` export and
// `AppSlot`/`hasAppScreen`, src/plugins/app-pages.tsx). A package registers one as a global component named
// AppScreen<App><Screen>: `app/components/app-screen/<App><Screen>.global.vue` in its layer, for example
// AppCallsSettings.global.vue for the `settings` screen of `app-calls`. An app left out of the build brings none.
import { getCurrentInstance } from 'vue'

const pascal = (value: string) => value.split(/[^a-zA-Z0-9]+/).filter(Boolean).map(part => part[0]!.toUpperCase() + part.slice(1)).join('')

/** The component name of an app's screen. */
export function appScreenName(app: string, screen: string): string {
  return `AppScreen${pascal(app)}${pascal(screen)}`
}

/** `has(app, screen)`: whether the build has that screen. Call it from a component's setup. */
export function useAppScreens() {
  const components = getCurrentInstance()?.appContext.components ?? {}
  return { has: (app: string, screen: string) => appScreenName(app, screen) in components }
}

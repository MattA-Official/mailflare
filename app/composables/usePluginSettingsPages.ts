// The enabled plugins that have their own page under Plugins in Settings. Ported from upstream's
// usePluginSettingsPages (src/plugins/plugin-slot.tsx, c663d05). Fork: a package lists its page in its layer's
// app.config.ts (`pluginSettingsPages`, merged across layers) and brings the screen as
// AppScreen<Plugin>SettingsPlugins (app/utils/app-screens.ts).
export type PluginSettingsPage = { id: string, title: string, description?: string }

declare module 'nuxt/schema' {
  interface AppConfigInput {
    pluginSettingsPages?: Record<string, { title: string, description?: string }>
  }
  interface AppConfig {
    pluginSettingsPages?: Record<string, { title: string, description?: string }>
  }
}

export function usePluginSettingsPages() {
  const config = useAppConfig()
  const { isEnabled } = usePlugins()
  return computed<PluginSettingsPage[]>(() => Object.entries(config.pluginSettingsPages ?? {})
    .filter(([id]) => isEnabled(id))
    .map(([id, page]) => ({ id, title: page.title, description: page.description })))
}

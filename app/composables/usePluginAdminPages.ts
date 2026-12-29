// The enabled plugins that have their own admin settings page, listed under their app in the Admin menu
// (upstream's useAdminPluginPages and the `admin.plugins` slot, 2f80be0). Fork: a package lists its page in its
// layer's app.config.ts (`pluginAdminPages`, merged across layers) and brings the screen as
// AppScreen<Plugin>AdminPlugins (app/utils/app-screens.ts). The page is /admin/plugins/<id>, primary admin only.
export type PluginAdminPage = { id: string, title: string, app?: string }

declare module 'nuxt/schema' {
  interface AppConfigInput {
    pluginAdminPages?: Record<string, { title: string, app?: string }>
  }
  interface AppConfig {
    pluginAdminPages?: Record<string, { title: string, app?: string }>
  }
}

export function usePluginAdminPages() {
  const config = useAppConfig()
  const { isEnabled } = usePlugins()
  return computed<PluginAdminPage[]>(() => Object.entries(config.pluginAdminPages ?? {})
    .filter(([id]) => isEnabled(id))
    .map(([id, page]) => ({ id, title: page.title, app: page.app })))
}

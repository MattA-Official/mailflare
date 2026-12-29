// The plugin's admin page (upstream's definePluginUi `settings` with the `admin.plugins` slot).
export default defineAppConfig({
  pluginAdminPages: {
    'email-spamlite': { title: 'Spam filter', app: 'app-email' },
  },
})

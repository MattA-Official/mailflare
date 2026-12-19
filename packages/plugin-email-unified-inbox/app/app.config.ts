// The plugin's page under Settings -> Plugins (upstream's definePluginUi `settings`). The page itself is the
// AppScreenEmailUnifiedInboxSettingsPlugins component.
export default defineAppConfig({
  pluginSettingsPages: {
    'email-unified-inbox': { title: 'Unified inbox', description: 'What the left menu shows, and for which inboxes.' },
  },
})

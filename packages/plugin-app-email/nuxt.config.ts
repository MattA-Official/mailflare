// The Email app as a Nuxt layer. nuxt.config.ts extends it when mailflare.config.json builds the app
// (scripts/resolve-plugins.mjs). Its mail pages and the message components are here; the composer, the dashboard
// shell and the shared `~/utils/messages` and `~/composables/messages` helpers stay in the root app.
export default defineNuxtConfig({})

// Conversation notes (upstream's email-notes plugin, 0.6.1) as a Nuxt layer, so its route stubs under server/api are
// mounted. Its screens are still the Email app's, which hides them while this plugin is off; upstream's mail.conversation
// and mail.list.note slots are not used by Email yet either.
export default defineNuxtConfig({})

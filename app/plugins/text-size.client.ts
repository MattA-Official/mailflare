// Applies the text size kept in this browser before the app renders, and follows changes made in other tabs
// (upstream's textSizeBootstrapScript and theme-sync).
import { TEXT_SIZE_STORAGE_KEY, applyTextSize, readTextSizePreference } from '~/utils/text-size'

export default defineNuxtPlugin(() => {
  applyTextSize(readTextSizePreference())
  window.addEventListener('storage', (event) => {
    if (event.key === TEXT_SIZE_STORAGE_KEY || event.key === null) applyTextSize(readTextSizePreference())
  })
})

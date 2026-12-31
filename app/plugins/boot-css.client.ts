// Applies plugin stylesheets kept in this browser before the app renders (upstream's bootCssScript, 24e2568).
import { applyBootCss } from '~/utils/boot-css'

export default defineNuxtPlugin(() => {
  applyBootCss()
})

// While on, opening an unread email leaves it unread. Ported from preview-mode.ts.
import type { Ref } from 'vue'

const STORAGE_KEY = 'mailflare-preview-mode'
const CHANGE_EVENT = 'mailflare:preview-mode-changed'

/** Read directly by the handlers that mark an opened email read. */
export function isPreviewMode(): boolean {
  if (!import.meta.client) return false
  try {
    return localStorage.getItem(STORAGE_KEY) === 'on'
  }
  catch {
    return false
  }
}

export function usePreviewMode(): [Readonly<Ref<boolean>>, (enabled: boolean) => void] {
  const enabled = useState('preview-mode', () => isPreviewMode())
  const listening = appScoped('preview-mode-listener', () => ({ on: false }))
  if (import.meta.client && !listening.on) {
    listening.on = true
    const sync = () => {
      enabled.value = isPreviewMode()
    }
    window.addEventListener(CHANGE_EVENT, sync)
    window.addEventListener('storage', sync)
  }
  function update(next: boolean) {
    try {
      localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off')
    }
    catch {
      return
    }
    enabled.value = next
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }
  return [readonly(enabled), update]
}

// How an open message sits next to the list: `columns` beside it, `split` below it, `rows` on its own.
// Ported from use-two-column-reading.ts, which keeps the key and the "on"/"off" values stored before
// there were three layouts.
import type { Ref } from 'vue'

export type ReadingLayout = 'columns' | 'split' | 'rows'

const STORAGE_KEY = 'mailflare-two-column-reading'
const CHANGE_EVENT = 'mailflare:two-column-reading-changed'

function readStored(): ReadingLayout {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'off') return 'rows'
    return stored === 'split' ? 'split' : 'columns'
  }
  catch {
    return 'columns'
  }
}

export function useReadingLayout(): [Readonly<Ref<ReadingLayout>>, (layout: ReadingLayout) => void] {
  const layout = useState<ReadingLayout>('reading-layout', () => (import.meta.client ? readStored() : 'columns'))
  const listening = appScoped('reading-layout-listener', () => ({ on: false }))
  if (import.meta.client && !listening.on) {
    listening.on = true
    const sync = () => {
      layout.value = readStored()
    }
    window.addEventListener(CHANGE_EVENT, sync)
    window.addEventListener('storage', sync)
  }
  function update(next: ReadingLayout) {
    try {
      localStorage.setItem(STORAGE_KEY, next === 'columns' ? 'on' : next === 'rows' ? 'off' : next)
    }
    catch {
      // The layout still applies until the page is closed.
    }
    layout.value = next
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }
  return [readonly(layout), update]
}

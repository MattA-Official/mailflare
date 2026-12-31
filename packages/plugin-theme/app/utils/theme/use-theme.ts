// Ported from upstream's plugin-theme src/use-theme.ts: the saved theme, kept in step with other tabs.
import { parseState, readStored, subscribeState, type State } from './theme-utils'

export function useTheme() {
  const stored = ref<string | null>(null)
  const read = () => { stored.value = readStored() }
  let stop: (() => void) | undefined
  onMounted(() => {
    read()
    stop = subscribeState(read)
  })
  onBeforeUnmount(() => stop?.())
  return computed<State>(() => parseState(stored.value))
}

// Shared by the Takeout cards: while a run goes, leaving the page asks first; unmounting the card stops
// the run (running it again skips what was imported). Returns the run's controller.
export function useLeaveGuard(running: Ref<boolean>) {
  const controller = shallowRef<AbortController | null>(null)
  const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault()
  watch(running, (isRunning) => {
    if (isRunning) window.addEventListener('beforeunload', onBeforeUnload)
    else window.removeEventListener('beforeunload', onBeforeUnload)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', onBeforeUnload)
    controller.value?.abort()
  })
  return controller
}

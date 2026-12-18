<script setup lang="ts">
// The call itself: tiles on the left that fill the space, a panel on the right when one is open, the bar underneath.
// Ported from upstream's packages/plugin-calls-cloudflare/src/call/call-screen.tsx (0.6.0).
import { useDocumentVisibility } from '@vueuse/core'
import type { CallPanel, RealtimeCall } from '../../composables/useRealtimeCall'
import { useCallStrings } from '../../utils/calls-cloudflare/strings'

const props = defineProps<{ call: RealtimeCall, video: boolean, link: string, onDelete?: () => Promise<void> }>()
const emit = defineEmits<{ leave: [] }>()
const text = useCallStrings()
const panel = ref<CallPanel | null>(null)
const me = computed(() => props.call.people.value.find(person => person.self))
const visibility = useDocumentVisibility()
const seen = ref(0)
// Messages are read while the chat is open in the tab in front; the ones from other people after that are unread.
const reading = computed(() => panel.value === 'chat' && visibility.value === 'visible')
watch([reading, () => props.call.chat.value.length], ([isReading, length]) => {
  if (isReading) seen.value = length
}, { immediate: true })
const unread = computed(() => (reading.value ? 0 : props.call.chat.value.slice(seen.value).filter(line => !line.mine).length))

// The tab title tells about new messages while the call is in the background, and goes back once they are read.
watch(unread, (count, _previous, onCleanup) => {
  if (count === 0) return
  const original = document.title
  document.title = text('call.newMessage', { count, title: original })
  onCleanup(() => { document.title = original })
})

function togglePanel(next: CallPanel) {
  panel.value = panel.value === next ? null : next
}
</script>

<template>
  <div class="relative flex h-dvh flex-col bg-muted">
    <header class="flex shrink-0 items-center px-4 pt-3">
      <CallsCloudflareBrand />
    </header>
    <UAlert
      v-if="call.error.value"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="call.error.value"
      role="alert"
      class="mx-4 mt-2 w-auto"
      close
      @update:open="call.clearError()"
    />
    <div class="relative flex min-h-0 flex-1 gap-2 p-2">
      <CallsCloudflareStage :people="call.people.value" />
      <CallsCloudflareSidePanel
        v-if="panel"
        :panel="panel"
        :video="video"
        :link="link"
        :on-delete="onDelete"
        :people="call.people.value"
        :chat="call.chat.value"
        :devices="call.devices.value"
        @close="panel = null"
        @send="call.sendChat"
        @choose-device="call.chooseDevice"
        @load-devices="call.loadDevices"
      />
    </div>
    <CallsCloudflareControlBar
      :video="video"
      :mic-on="!!me?.audioEnabled"
      :camera-on="!!me?.videoEnabled"
      :sharing="!!me?.screenShareEnabled"
      :hand-up="!!me?.raised"
      :panel="panel"
      :people-count="call.people.value.length"
      :unread="unread"
      @mic="call.toggleMic"
      @camera="call.toggleCamera"
      @share="call.toggleShare"
      @hand="call.toggleHand"
      @leave="emit('leave')"
      @panel="togglePanel"
    />
  </div>
</template>

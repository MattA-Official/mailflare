<script setup lang="ts">
// The bar along the bottom, like a meeting app's: your devices in the middle, the side panels on the right.
// Ported from upstream's packages/plugin-calls-cloudflare/src/call/control-bar.tsx (0.6.0).
import { useIntervalFn } from '@vueuse/core'
import type { CallPanel } from '../../composables/useRealtimeCall'
import { useCallStrings } from '../../utils/calls-cloudflare/strings'

const props = defineProps<{
  video: boolean
  micOn: boolean
  cameraOn: boolean
  sharing: boolean
  handUp: boolean
  panel: CallPanel | null
  peopleCount: number
  /** Chat messages from other people that were not read yet. */
  unread: number
}>()
const emit = defineEmits<{ mic: [], camera: [], share: [], hand: [], leave: [], panel: [panel: CallPanel] }>()
const text = useCallStrings()
const more = ref(false)
const now = shallowRef(new Date())
useIntervalFn(() => { now.value = new Date() }, 15_000)
const clock = computed(() => now.value.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))

// A round button: red while a device is off, tinted while its panel or state is on.
function tone(options: { on?: boolean, active?: boolean }) {
  if (options.on === false) return { color: 'error' as const, variant: 'solid' as const }
  if (options.active) return { color: 'primary' as const, variant: 'soft' as const }
  return { color: 'neutral' as const, variant: 'soft' as const }
}

function choose(action: () => void) {
  more.value = false
  action()
}

const moreRows = computed(() => [
  { key: 'hand', label: props.handUp ? text('call.lowerHand') : text('call.raiseHand'), icon: 'i-lucide-hand', active: props.handUp, run: () => emit('hand') },
  ...(props.video ? [{ key: 'share', label: props.sharing ? text('call.stopPresenting') : text('call.present'), icon: 'i-lucide-presentation', active: props.sharing, run: () => emit('share') }] : []),
  { key: 'info', label: text('call.details'), icon: 'i-lucide-info', active: props.panel === 'info', run: () => emit('panel', 'info') },
  { key: 'people', label: text('call.people'), icon: 'i-lucide-users', active: props.panel === 'people', badge: props.peopleCount, run: () => emit('panel', 'people') },
  { key: 'chat', label: text('call.chat'), icon: 'i-lucide-message-square', active: props.panel === 'chat', badge: props.unread, run: () => emit('panel', 'chat') },
  { key: 'settings', label: text('call.settings'), icon: 'i-lucide-settings', active: props.panel === 'settings', run: () => emit('panel', 'settings') },
])

const sideButtons = computed(() => [
  { key: 'info' as const, label: text('call.details'), icon: 'i-lucide-info' },
  { key: 'people' as const, label: text('call.people'), icon: 'i-lucide-users', badge: props.peopleCount },
  { key: 'chat' as const, label: props.unread ? text('call.chatUnread', { count: props.unread }) : text('call.chat'), icon: 'i-lucide-message-square', badge: props.unread },
  { key: 'settings' as const, label: text('call.settings'), icon: 'i-lucide-settings' },
])
</script>

<template>
  <footer class="flex min-h-20 shrink-0 items-center justify-center gap-x-6 px-4 py-2 md:justify-between">
    <div class="hidden w-48 truncate text-sm md:block">
      {{ clock }} <span class="mx-1 text-muted">|</span> {{ video ? text('call.videoCallLabel') : text('call.callLabel') }}
    </div>
    <div class="flex items-center justify-center gap-2 md:flex-1 md:gap-3">
      <UButton v-bind="tone({ on: micOn })" :icon="micOn ? 'i-lucide-mic' : 'i-lucide-mic-off'" size="xl" class="rounded-full" :aria-label="micOn ? text('call.micOff') : text('call.micOn')" :aria-pressed="!micOn" @click="emit('mic')" />
      <UButton v-if="video" v-bind="tone({ on: cameraOn })" :icon="cameraOn ? 'i-lucide-video' : 'i-lucide-video-off'" size="xl" class="rounded-full" :aria-label="cameraOn ? text('call.cameraOff') : text('call.cameraOn')" :aria-pressed="!cameraOn" @click="emit('camera')" />
      <UButton v-bind="tone({ active: handUp })" icon="i-lucide-hand" size="xl" class="rounded-full max-md:hidden" :aria-label="handUp ? text('call.lowerHand') : text('call.raiseHand')" :aria-pressed="handUp" @click="emit('hand')" />
      <UButton v-if="video" v-bind="tone({ active: sharing })" icon="i-lucide-presentation" size="xl" class="rounded-full max-md:hidden" :aria-label="sharing ? text('call.stopPresenting') : text('call.present')" :aria-pressed="sharing" @click="emit('share')" />
      <UButton color="error" icon="i-lucide-phone-off" size="xl" class="rounded-full px-5" :aria-label="text('call.leave')" @click="emit('leave')" />
      <UChip :text="unread || undefined" :show="unread > 0" size="3xl" class="md:hidden">
        <UButton v-bind="tone({ active: more || !!panel || handUp })" icon="i-lucide-ellipsis-vertical" size="xl" class="rounded-full" :aria-label="unread ? text('call.moreUnread', { count: unread }) : text('call.more')" @click="more = true" />
      </UChip>
    </div>
    <div class="hidden shrink-0 items-center justify-end gap-1 md:flex md:w-48">
      <UChip v-for="button in sideButtons" :key="button.key" :text="button.badge || undefined" :show="!!button.badge" size="3xl">
        <UButton v-bind="tone({ active: panel === button.key })" :icon="button.icon" size="xl" class="rounded-full" :aria-label="button.label" :aria-pressed="panel === button.key" @click="emit('panel', button.key)" />
      </UChip>
    </div>
    <UModal v-model:open="more" :title="text('call.more')">
      <template #body>
        <div class="flex flex-col gap-1">
          <UButton
            v-for="row in moreRows"
            :key="row.key"
            :icon="row.icon"
            :label="row.label"
            :color="row.active ? 'primary' : 'neutral'"
            :variant="row.active ? 'soft' : 'ghost'"
            size="lg"
            block
            class="justify-start"
            @click="choose(row.run)"
          >
            <template v-if="row.badge" #trailing>
              <span class="ms-auto text-muted">{{ row.badge }}</span>
            </template>
          </UButton>
        </div>
      </template>
    </UModal>
  </footer>
</template>

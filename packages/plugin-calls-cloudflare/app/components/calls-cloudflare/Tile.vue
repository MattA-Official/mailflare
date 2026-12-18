<script setup lang="ts">
// One person (or one shared screen) in the grid: their video, or their initials while the camera is off.
// Ported from upstream's packages/plugin-calls-cloudflare/src/call/tile.tsx (0.6.0).
import type { CallPerson } from '../../composables/useRealtimeCall'
import { useCallStrings } from '../../utils/calls-cloudflare/strings'

const props = withDefaults(defineProps<{ person: CallPerson, screen?: boolean, width: number, height: number }>(), { screen: false })
const text = useCallStrings()
const video = ref<HTMLVideoElement | null>(null)
const showVideo = computed(() => props.screen || props.person.videoEnabled)
const speaking = computed(() => props.person.speaking && !props.screen)
const initials = computed(() => props.person.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('') || '?')
const label = computed(() => {
  if (props.screen) return text('call.presenting', { name: props.person.self ? text('call.you') : props.person.name })
  return props.person.self ? text('call.youSuffix', { name: props.person.name }) : props.person.name
})

watch([video, () => props.person.source, showVideo], ([element, source, show], _previous, onCleanup) => {
  if (!element || !show) return
  if (props.screen) source.registerScreenshareVideoElement(element)
  else source.registerVideoElement(element)
  onCleanup(() => {
    if (props.screen) source.deregisterScreenshareVideoElement(element)
    else source.deregisterVideoElement(element)
  })
}, { immediate: true })
</script>

<template>
  <div class="relative overflow-hidden rounded-xl bg-accented" :class="speaking && 'ring-4 ring-primary'" :style="{ width: `${width}px`, height: `${height}px` }">
    <!-- Remote sound is played by the call client itself, so every video element stays muted. -->
    <video v-if="showVideo" ref="video" autoplay playsinline muted class="size-full" :class="[screen ? 'object-contain' : 'object-cover', person.self && !screen && '-scale-x-100']" />
    <div v-else class="flex size-full items-center justify-center">
      <span class="flex size-1/4 min-h-12 min-w-12 items-center justify-center rounded-full bg-primary text-2xl font-medium text-inverted">{{ initials }}</span>
    </div>
    <div class="absolute inset-x-2 bottom-2 flex items-center gap-1.5 text-sm text-white">
      <span class="truncate rounded bg-black/50 px-2 py-0.5">{{ label }}</span>
    </div>
    <div class="absolute top-2 right-2 flex items-center gap-1.5">
      <span v-if="person.raised && !screen" class="flex rounded-full bg-warning p-1.5 text-inverted"><UIcon name="i-lucide-hand" class="size-4" /></span>
      <span v-if="!person.audioEnabled && !screen" class="flex rounded-full bg-black/60 p-1.5 text-white"><UIcon name="i-lucide-mic-off" class="size-4" /></span>
    </div>
  </div>
</template>

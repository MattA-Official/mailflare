<script setup lang="ts">
// Before joining: see yourself, choose microphone and camera on or off, give a name. Nothing is shared until Join.
// Ported from upstream's packages/plugin-calls-cloudflare/src/call/prejoin.tsx (0.6.0).
import type { CallClient } from '../../composables/useRealtimeCall'
import { useCallStrings } from '../../utils/calls-cloudflare/strings'

const props = defineProps<{ client: CallClient, video: boolean, micOn: boolean, cameraOn: boolean, busy: boolean, error: string | null }>()
const emit = defineEmits<{ mic: [], camera: [], join: [] }>()
const name = defineModel<string>('name', { required: true })
const text = useCallStrings()
const preview = ref<HTMLVideoElement | null>(null)

watch([preview, () => props.cameraOn], ([element, on], _previous, onCleanup) => {
  if (!element || !on) return
  props.client.self.registerVideoElement(element, true)
  onCleanup(() => props.client.self.deregisterVideoElement(element, true))
}, { immediate: true })
</script>

<template>
  <main class="relative flex min-h-dvh items-center justify-center bg-default p-4">
    <div class="absolute top-3 left-4">
      <CallsCloudflareBrand />
    </div>
    <div class="grid w-full max-w-4xl items-center gap-8 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div class="relative aspect-video overflow-hidden rounded-xl bg-accented">
        <video v-if="video && cameraOn" ref="preview" autoplay playsinline muted class="size-full -scale-x-100 object-cover" />
        <div v-else class="flex h-full items-center justify-center text-muted">
          {{ video ? text('call.cameraOffPreview') : text('call.voiceCall') }}
        </div>
        <div class="absolute inset-x-0 bottom-4 flex justify-center gap-3">
          <UButton
            :icon="micOn ? 'i-lucide-mic' : 'i-lucide-mic-off'"
            :color="micOn ? 'neutral' : 'error'"
            :variant="micOn ? 'outline' : 'solid'"
            size="xl"
            class="rounded-full"
            :aria-label="micOn ? text('call.micOff') : text('call.micOn')"
            @click="emit('mic')"
          />
          <UButton
            v-if="video"
            :icon="cameraOn ? 'i-lucide-video' : 'i-lucide-video-off'"
            :color="cameraOn ? 'neutral' : 'error'"
            :variant="cameraOn ? 'outline' : 'solid'"
            size="xl"
            class="rounded-full"
            :aria-label="cameraOn ? text('call.cameraOff') : text('call.cameraOn')"
            @click="emit('camera')"
          />
        </div>
      </div>
      <form class="space-y-4" @submit.prevent="emit('join')">
        <h1 class="text-2xl font-medium text-highlighted">
          {{ text('call.ready') }}
        </h1>
        <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :description="error" role="alert" />
        <UFormField :label="text('join.name')" :help="video ? text('call.hintVideo') : text('call.hintVoice')">
          <UInput v-model="name" :maxlength="60" autocomplete="name" :placeholder="text('join.namePlaceholder')" />
        </UFormField>
        <UButton type="submit" block :loading="busy">
          {{ busy ? text('join.joining') : text('call.joinNow') }}
        </UButton>
      </form>
    </div>
  </main>
</template>

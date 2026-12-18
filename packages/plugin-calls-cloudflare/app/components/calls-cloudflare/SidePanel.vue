<script setup lang="ts">
// The panel on the right: call details, people, chat, and the microphone, speaker and camera to use.
// Ported from upstream's packages/plugin-calls-cloudflare/src/call/side-panel.tsx (0.6.0).
import type { CallDevices, CallPanel, CallPerson, ChatLine } from '../../composables/useRealtimeCall'
import { useCallStrings } from '../../utils/calls-cloudflare/strings'

const props = defineProps<{
  panel: CallPanel
  video: boolean
  link: string
  /** Only for the owner of the room: deletes it for everyone. */
  onDelete?: () => Promise<void>
  people: CallPerson[]
  chat: ChatLine[]
  devices: CallDevices | null
}>()
const emit = defineEmits<{ close: [], send: [text: string], chooseDevice: [device: MediaDeviceInfo], loadDevices: [] }>()
const text = useCallStrings()
const { copy, copied } = useCopy()
const message = ref('')
const confirming = ref(false)
const deleting = ref(false)
const deleteError = ref('')
const end = ref<HTMLElement | null>(null)

const titles = computed<Record<CallPanel, string>>(() => ({ info: text('call.details'), people: text('call.people'), chat: text('call.messagesTitle'), settings: text('call.settings') }))

watch(() => props.panel, (panel) => {
  if (panel === 'settings') emit('loadDevices')
}, { immediate: true })
watch([() => props.chat.length, () => props.panel], () => {
  void nextTick(() => end.value?.scrollIntoView({ block: 'end' }))
}, { immediate: true })

async function remove() {
  if (!props.onDelete) return
  deleting.value = true
  deleteError.value = ''
  try {
    await props.onDelete()
  }
  catch (caught) {
    deleteError.value = caught instanceof Error ? caught.message : text('call.deleteFailed')
    deleting.value = false
  }
}

function submit() {
  const value = message.value.trim()
  if (!value) return
  emit('send', value)
  message.value = ''
}

type DeviceKind = 'audio' | 'speaker' | 'video'
const deviceRows = computed(() => {
  const devices = props.devices
  if (!devices) return []
  const rows: { kind: DeviceKind, label: string, list: MediaDeviceInfo[], current?: MediaDeviceInfo }[] = [{ kind: 'audio', label: text('call.microphone'), list: devices.audio, current: devices.current.audio }]
  if (devices.speaker.length) rows.push({ kind: 'speaker', label: text('call.speaker'), list: devices.speaker, current: devices.current.speaker })
  if (props.video) rows.push({ kind: 'video', label: text('call.camera'), list: devices.video, current: devices.current.video })
  return rows.map(row => ({ ...row, items: row.list.map((device, index) => ({ value: device.deviceId, label: device.label || `${row.label} ${index + 1}` })) }))
})

function chooseDevice(list: MediaDeviceInfo[], id: unknown) {
  const device = list.find(entry => entry.deviceId === id)
  if (device) emit('chooseDevice', device)
}
</script>

<template>
  <aside class="flex h-full w-90 max-w-full shrink-0 flex-col rounded-2xl bg-default shadow-xl max-md:absolute max-md:inset-2 max-md:z-10 max-md:w-auto">
    <header class="flex items-center justify-between px-5 py-4">
      <h2 class="text-lg font-medium text-highlighted">
        {{ titles[panel] }}
      </h2>
      <UButton icon="i-lucide-x" color="neutral" variant="ghost" class="rounded-full" :aria-label="text('call.close')" @click="emit('close')" />
    </header>
    <div class="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-5">
      <template v-if="panel === 'info'">
        <section class="space-y-2">
          <h3 class="text-sm font-medium text-highlighted">
            {{ text('call.joiningInfo') }}
          </h3>
          <p class="text-sm break-all text-muted">
            {{ link }}
          </p>
          <UButton color="neutral" variant="outline" size="sm" :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'" :label="copied ? text('call.copied') : text('call.copyInfo')" @click="copy(link)" />
        </section>
        <section v-if="onDelete" class="space-y-2">
          <h3 class="text-sm font-medium text-highlighted">
            {{ text('call.deleteRoom') }}
          </h3>
          <p class="text-sm text-muted">
            {{ text('call.deleteHelp') }}
          </p>
          <p v-if="deleteError" role="alert" class="text-sm text-error">
            {{ deleteError }}
          </p>
          <div v-if="confirming" class="flex gap-2">
            <UButton color="error" size="sm" :loading="deleting" :label="deleting ? text('call.deleting') : text('call.confirmDelete')" @click="remove" />
            <UButton color="neutral" variant="outline" size="sm" :disabled="deleting" :label="text('call.cancel')" @click="confirming = false" />
          </div>
          <UButton v-else color="neutral" variant="outline" size="sm" icon="i-lucide-trash-2" :label="text('call.deleteRoom')" @click="confirming = true" />
        </section>
        <section class="space-y-2">
          <h3 class="text-sm font-medium text-highlighted">
            {{ text('call.type') }}
          </h3>
          <p class="text-sm text-muted">
            {{ video ? text('call.typeVideo') : text('call.typeVoice') }}
          </p>
        </section>
      </template>

      <ul v-else-if="panel === 'people'" class="space-y-1">
        <li v-for="person in people" :key="person.id" class="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-elevated/50">
          <UAvatar :alt="person.name" size="md" />
          <span class="min-w-0 flex-1 truncate text-sm">{{ person.self ? text('call.youSuffix', { name: person.name }) : person.name }}</span>
          <UIcon v-if="person.raised" name="i-lucide-hand" class="size-4.5 text-warning" />
          <UIcon :name="person.audioEnabled ? 'i-lucide-mic' : 'i-lucide-mic-off'" class="size-4.5" :class="person.audioEnabled ? 'text-muted' : 'text-dimmed'" />
        </li>
      </ul>

      <div v-else-if="panel === 'chat'" class="space-y-3">
        <p v-if="chat.length === 0" class="text-sm text-muted">
          {{ text('call.chatEmpty') }}
        </p>
        <div v-for="line in chat" :key="line.id" class="space-y-0.5">
          <p class="text-xs text-muted">
            <span class="font-medium text-highlighted">{{ line.mine ? text('call.you') : line.name }}</span>
            · {{ new Date(line.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }}
          </p>
          <p class="text-sm break-words whitespace-pre-wrap">
            {{ line.text }}
          </p>
        </div>
        <div ref="end" />
      </div>

      <template v-else-if="panel === 'settings'">
        <template v-if="devices">
          <UFormField v-for="row in deviceRows" :key="row.kind" :label="row.label">
            <USelect :items="row.items" :model-value="row.current?.deviceId" :placeholder="text('call.default')" @update:model-value="chooseDevice(row.list, $event)" />
          </UFormField>
        </template>
        <p v-else class="text-sm text-muted">
          {{ text('call.findingDevices') }}
        </p>
      </template>
    </div>
    <form v-if="panel === 'chat'" class="flex items-center gap-2 border-t border-default p-3" @submit.prevent="submit">
      <UInput v-model="message" :maxlength="2000" :placeholder="text('call.messagePlaceholder')" :aria-label="text('call.message')" class="flex-1" />
      <UButton type="submit" icon="i-lucide-send-horizontal" variant="ghost" class="rounded-full" :disabled="!message.trim()" :aria-label="text('call.send')" />
    </form>
  </aside>
</template>

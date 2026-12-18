// Everything the call screen reads from a RealtimeKit client, kept in step by the client's own events: who is in the
// call, whose microphone and camera are on, the chat, raised hands and who is speaking. The actions it returns are
// the ones the controls call. Browser refusals (no camera, permission denied) come back as `error`, not as exceptions.
// Ported from upstream's packages/plugin-calls-cloudflare/src/call/use-call.ts (0.6.0).
import type RealtimeKitClient from '@cloudflare/realtimekit'

export type CallClient = RealtimeKitClient

/** One tile's worth of what the screen shows about a person. */
export type CallPerson = {
  id: string
  name: string
  self: boolean
  audioEnabled: boolean
  videoEnabled: boolean
  screenShareEnabled: boolean
  raised: boolean
  speaking: boolean
  /** The SDK's own object, for the video elements. */
  source: PersonSource
}

export type PersonSource = {
  registerVideoElement: (element: HTMLVideoElement, isPreview?: boolean) => void
  deregisterVideoElement: (element?: HTMLVideoElement, isPreview?: boolean) => void
  registerScreenshareVideoElement: (element: HTMLVideoElement) => void
  deregisterScreenshareVideoElement: (element: HTMLVideoElement) => void
}

export type ChatLine = { id: string, name: string, text: string, time: number, mine: boolean }

export type CallDevices = { audio: MediaDeviceInfo[], video: MediaDeviceInfo[], speaker: MediaDeviceInfo[], current: { audio?: MediaDeviceInfo, video?: MediaDeviceInfo, speaker?: MediaDeviceInfo } }

type Listener = (...args: unknown[]) => void
type Emitter = { on: (event: string, listener: Listener) => unknown, off: (event: string, listener: Listener) => unknown }

/** The custom message a raised hand travels in. */
export const HAND_MESSAGE = 'mailflare-hand'

const message = (error: unknown) => (error instanceof Error && error.message ? error.message : 'That did not work')

export function useRealtimeCall(client: Ref<CallClient | null>) {
  // The client's own objects change in place; this counter tells Vue to read them again.
  const version = ref(0)
  const raised = ref<ReadonlySet<string>>(new Set())
  const speakerId = ref<string | null>(null)
  const error = ref<string | null>(null)
  const devices = shallowRef<CallDevices | null>(null)
  let speakerTimer: ReturnType<typeof setTimeout> | null = null
  const bump = () => { version.value += 1 }

  watch(client, (current, _previous, onCleanup) => {
    if (!current) return
    const joined = current.participants.joined as unknown as Emitter
    const subscriptions: [Emitter, string, Listener][] = [
      ...['participantJoined', 'participantLeft', 'participantsUpdate', 'videoUpdate', 'audioUpdate', 'screenShareUpdate', 'participantsCleared'].map(event => [joined, event, bump] as [Emitter, string, Listener]),
      ...['audioUpdate', 'videoUpdate', 'screenShareUpdate', 'deviceUpdate', 'deviceListUpdate', 'roomJoined', 'roomLeft'].map(event => [current.self as unknown as Emitter, event, bump] as [Emitter, string, Listener]),
      [current.chat as unknown as Emitter, 'chatUpdate', bump],
    ]
    const onSpeaker: Listener = (payload) => {
      speakerId.value = (payload as { peerId: string }).peerId
      // Silence for a moment clears the highlight.
      if (speakerTimer) clearTimeout(speakerTimer)
      speakerTimer = setTimeout(() => { speakerId.value = null }, 2500)
    }
    const onBroadcast: Listener = (payload) => {
      const { type, payload: data, peerId } = payload as { type: string, payload: { raised?: boolean }, peerId: string }
      if (type !== HAND_MESSAGE) return
      const next = new Set(raised.value)
      if (data?.raised) next.add(peerId)
      else next.delete(peerId)
      raised.value = next
    }
    const everyone = current.participants as unknown as Emitter
    for (const [emitter, event, listener] of subscriptions) emitter.on(event, listener)
    everyone.on('activeSpeaker', onSpeaker)
    everyone.on('broadcastedMessage', onBroadcast)
    bump()
    onCleanup(() => {
      for (const [emitter, event, listener] of subscriptions) emitter.off(event, listener)
      everyone.off('activeSpeaker', onSpeaker)
      everyone.off('broadcastedMessage', onBroadcast)
      if (speakerTimer) clearTimeout(speakerTimer)
    })
  }, { immediate: true })

  const others = computed(() => {
    void version.value
    return client.value ? Array.from(client.value.participants.joined.values()) : []
  })

  // A person who left no longer has a raised hand.
  watch(() => others.value.map(person => person.id).join(','), () => {
    const present = new Set(others.value.map(person => person.id))
    const next = new Set([...raised.value].filter(id => present.has(id) || id === client.value?.self.id))
    if (next.size !== raised.value.size) raised.value = next
  })

  const people = computed<CallPerson[]>(() => {
    void version.value
    const current = client.value
    if (!current) return []
    const self = current.self
    return [
      { id: self.id, name: self.name || 'You', self: true, audioEnabled: self.audioEnabled, videoEnabled: self.videoEnabled, screenShareEnabled: self.screenShareEnabled, raised: raised.value.has(self.id), speaking: speakerId.value === self.id, source: self as unknown as PersonSource },
      ...others.value.map(person => ({ id: person.id, name: person.name || 'Guest', self: false, audioEnabled: person.audioEnabled, videoEnabled: person.videoEnabled, screenShareEnabled: person.screenShareEnabled, raised: raised.value.has(person.id), speaking: speakerId.value === person.id, source: person as unknown as PersonSource })),
    ]
  })

  const chat = computed<ChatLine[]>(() => {
    void version.value
    const current = client.value
    if (!current) return []
    return current.chat.messages.flatMap(entry => ((entry.type as string) === 'text'
      ? [{ id: entry.id, name: entry.displayName, text: (entry as { message: string }).message, time: entry.time instanceof Date ? entry.time.getTime() : Date.now(), mine: entry.userId === current.self.userId }]
      : []))
  })

  async function run(action: () => Promise<unknown>) {
    error.value = null
    try {
      await action()
    }
    catch (caught) {
      error.value = message(caught)
    }
    bump()
  }

  const self = () => client.value?.self

  return {
    people,
    chat,
    devices,
    error,
    clearError: () => { error.value = null },
    toggleMic: () => run(async () => { const me = self(); if (me) await (me.audioEnabled ? me.disableAudio() : me.enableAudio()) }),
    toggleCamera: () => run(async () => { const me = self(); if (me) await (me.videoEnabled ? me.disableVideo() : me.enableVideo()) }),
    toggleShare: () => run(async () => { const me = self(); if (me) await (me.screenShareEnabled ? me.disableScreenShare() : me.enableScreenShare()) }),
    toggleHand: () => run(async () => {
      const current = client.value
      if (!current) return
      const next = !raised.value.has(current.self.id)
      await current.participants.broadcastMessage(HAND_MESSAGE, { raised: next })
      const copy = new Set(raised.value)
      if (next) copy.add(current.self.id)
      else copy.delete(current.self.id)
      raised.value = copy
    }),
    sendChat: (text: string) => run(async () => { await client.value?.chat.sendTextMessage(text) }),
    setName: (name: string) => client.value?.self.setName(name),
    join: () => run(async () => {
      await client.value?.join()
      void client.value?.self.playAudio?.()
    }),
    leave: () => run(async () => { await client.value?.leave() }),
    loadDevices: () => run(async () => {
      const me = self()
      if (!me) return
      const [audio, video, speaker] = await Promise.all([me.getAudioDevices(), me.getVideoDevices(), me.getSpeakerDevices().catch(() => [] as MediaDeviceInfo[])])
      devices.value = { audio, video, speaker, current: me.getCurrentDevices() }
    }),
    chooseDevice: (device: MediaDeviceInfo) => run(async () => {
      const me = self()
      await me?.setDevice(device)
      if (me && devices.value) devices.value = { ...devices.value, current: me.getCurrentDevices() }
    }),
  }
}

export type RealtimeCall = ReturnType<typeof useRealtimeCall>

/** The panels on the right of the call screen. */
export type CallPanel = 'info' | 'people' | 'chat' | 'settings'

<script setup lang="ts">
// The page a guest opens from an invitation. It gets a pass from this installation (never from the browser to
// Cloudflare directly, so the API token stays on the server), shows the "ready to join" screen, then the call.
// Whether the call has video comes from the signed address, and the server confirms it in its answer.
// Ported from upstream's packages/plugin-calls-cloudflare/src/join-screen.tsx (0.6.0).
import { isMeetingId } from '../../../src/config'
import { useRealtimeCall, type CallClient } from '../../composables/useRealtimeCall'
import { useCallStrings } from '../../utils/calls-cloudflare/strings'

definePageMeta({ auth: { mode: 'public' } })

type Phase = 'loading' | 'prejoin' | 'joining' | 'call' | 'left' | 'deleting' | 'error'

const route = useRoute()
const text = useCallStrings()
useHead({ title: () => text('join.title') })

const phase = ref<Phase>('loading')
const client = shallowRef<CallClient | null>(null)
const video = ref(false)
const name = ref('')
const failure = ref('')
// Set when the visitor is signed in to this installation: their account name is used, and leaving goes back to Calls.
const signedIn = ref(false)
// The row of this room in the signed-in visitor's own calls, so only its owner is offered "Delete room".
const ownedRoom = ref<string | null>(null)
const call = useRealtimeCall(client)
const me = computed(() => call.people.value.find(person => person.self))
const link = ref('')

/** The meeting id is the last part of the address: /calls/<id>?m=…&s=… */
const meetingId = computed(() => {
  const id = typeof route.params.id === 'string' ? route.params.id : ''
  return isMeetingId(id) ? id.toLowerCase() : null
})

async function lookUpAccount(id: string | null) {
  // A guest has no account and the answer is 401; a signed-in visitor joins under their account name.
  try {
    const response = await fetch('/api/auth/me', { cache: 'no-store', headers: getAuthHeaders() })
    if (!response.ok) return
    const body = (await response.json()) as { user?: { name?: string | null, email?: string | null } }
    const account = body.user?.name?.trim() || body.user?.email?.split('@')[0] || ''
    signedIn.value = true
    if (account && !name.value) name.value = account.slice(0, 60)
    const rooms = await fetch('/api/calls/meetings', { cache: 'no-store', headers: getAuthHeaders() })
    if (!rooms.ok || !id) return
    const list = ((await rooms.json()) as { meetings?: { id: string, joinUrl: string }[] }).meetings ?? []
    ownedRoom.value = list.find(room => room.joinUrl.toLowerCase().includes(`/calls/${id}`))?.id ?? null
  }
  catch {
    // Not signed in, or offline: stay a guest.
  }
}

async function start(id: string | null) {
  if (!id) {
    failure.value = text('join.invalid')
    phase.value = 'error'
    return
  }
  try {
    const response = await fetch('/api/plugins/calls-cloudflare/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ meetingId: id, name: 'Guest', mode: route.query.m, signature: route.query.s }),
    })
    const body = (await response.json().catch(() => null)) as { authToken?: string, video?: boolean, error?: string } | null
    if (!response.ok || !body?.authToken) throw new Error(body?.error ?? text('join.failed'))
    // Loaded only now: the call client is large and only a guest who joins needs it.
    const { default: RealtimeKit } = await import('@cloudflare/realtimekit')
    const created = await RealtimeKit.init({
      authToken: body.authToken,
      defaults: { audio: false, video: false },
      // Without this the client plays nobody: other people's microphones arrive but make no sound.
      modules: { experimentalAudioPlayback: true },
    } as Parameters<typeof RealtimeKit.init>[0])
    video.value = body.video === true
    client.value = created
    phase.value = 'prejoin'
  }
  catch (caught) {
    failure.value = caught instanceof Error ? caught.message : text('join.failed')
    phase.value = 'error'
  }
}

// Leaves the call when the page goes away, so the guest does not stay in the room as a ghost.
// Closing the tab or reloading does not unmount anything, so `pagehide` is needed for those.
function leaveRoom() {
  if (client.value?.self.roomJoined) void client.value.leave().catch(() => undefined)
}
// A page brought back by the Back button has already left, so it starts over.
function restart(event: PageTransitionEvent) {
  if (event.persisted) window.location.reload()
}

onMounted(() => {
  link.value = window.location.href
  void lookUpAccount(meetingId.value)
  void start(meetingId.value)
  window.addEventListener('pagehide', leaveRoom)
  window.addEventListener('pageshow', restart)
})
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', leaveRoom)
  window.removeEventListener('pageshow', restart)
  leaveRoom()
})

async function join() {
  phase.value = 'joining'
  call.setName(name.value.trim() || 'Guest')
  await call.join()
  phase.value = client.value?.self.roomJoined ? 'call' : 'prejoin'
}

/** Asks the server to delete the owner's room. */
async function removeRoom() {
  if (!ownedRoom.value) return
  const response = await fetch(`/api/calls/meetings?id=${encodeURIComponent(ownedRoom.value)}`, { method: 'DELETE', headers: getAuthHeaders() })
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? text('join.deleteFailed'))
  }
}

async function leave() {
  // The owner of a room who is also its last person takes the room away with them, after saying so.
  const last = call.people.value.filter(person => !person.self).length === 0
  if (ownedRoom.value && last) {
    phase.value = 'deleting'
    await call.leave().catch(() => undefined)
    try {
      // Long enough to read the message, then the room is deleted.
      await Promise.all([removeRoom(), new Promise(resolve => setTimeout(resolve, 2000))])
      window.location.assign('/calls')
    }
    catch (caught) {
      failure.value = caught instanceof Error ? caught.message : text('join.deleteFailed')
      phase.value = 'error'
    }
    return
  }
  await call.leave()
  // An account goes back to its calls; a guest has nowhere to go but the "you left" screen.
  if (signedIn.value) window.location.assign('/calls')
  else phase.value = 'left'
}

/** Deletes the room for everyone (its owner only), then leaves for the calls page. */
async function deleteRoom() {
  await removeRoom()
  await call.leave().catch(() => undefined)
  window.location.assign('/calls')
}

function reload() {
  window.location.reload()
}
</script>

<template>
  <CallsCloudflareCallScreen v-if="phase === 'call' && client" :call="call" :video="video" :link="link" :on-delete="ownedRoom ? deleteRoom : undefined" @leave="leave" />
  <main v-else-if="phase === 'loading' || phase === 'joining' || phase === 'deleting'" class="relative flex min-h-dvh flex-col items-center justify-center gap-3 bg-default p-4 text-center text-muted" role="status" aria-live="polite">
    <div class="absolute top-3 left-4">
      <CallsCloudflareBrand />
    </div>
    <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" />
    <p>{{ phase === 'deleting' ? text('join.lastOut') : text('join.joining') }}</p>
  </main>
  <CallsCloudflarePrejoin
    v-else-if="phase === 'prejoin' && client"
    v-model:name="name"
    :client="client"
    :video="video"
    :mic-on="!!me?.audioEnabled"
    :camera-on="!!me?.videoEnabled"
    :busy="false"
    :error="call.error.value"
    @mic="call.toggleMic"
    @camera="call.toggleCamera"
    @join="join"
  />
  <main v-else class="relative flex min-h-dvh items-center justify-center bg-default p-4">
    <div class="absolute top-3 left-4">
      <CallsCloudflareBrand />
    </div>
    <UCard class="w-full max-w-sm" :ui="{ body: 'space-y-4' }">
      <UAlert v-if="phase === 'error'" color="error" variant="subtle" icon="i-lucide-circle-alert" :description="failure" role="alert" />
      <template v-if="phase === 'left'">
        <h1 class="text-lg font-semibold text-highlighted">
          {{ text('join.left') }}
        </h1>
        <UButton block :label="text('join.rejoin')" @click="reload" />
      </template>
    </UCard>
  </main>
</template>

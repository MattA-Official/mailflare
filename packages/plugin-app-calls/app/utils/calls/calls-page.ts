// The Calls page's requests. Ported from upstream's packages/plugin-app-calls/src/pages/calls/page-utils.ts (0.6.0).
export type Meeting = { id: string, joinUrl: string, startsAt: number, endsAt: number, instant: boolean, video: boolean }

export async function fetchMeetings(): Promise<Meeting[]> {
  return (await api<{ meetings: Meeting[] }>('/api/calls/meetings')).meetings
}

/** Starts a call now, with video or voice only; the answer is the address to open. */
export function startCall(video: boolean): Promise<{ joinUrl: string }> {
  return api<{ joinUrl: string }>('/api/calls/meetings', { method: 'POST', body: { video } })
}

/** Deletes one of your rooms: everyone inside leaves and the link stops working. */
export async function deleteCall(id: string): Promise<void> {
  await api(`/api/calls/meetings?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export type VideoSettings = { providers: { provider: string, name: string, pluginId: string | null }[], chosen: string | null }

export function fetchVideoSettings(): Promise<VideoSettings> {
  return api<VideoSettings>('/api/calls/settings')
}

export function saveVideoProvider(provider: string | null): Promise<VideoSettings> {
  return api<VideoSettings>('/api/calls/settings', { method: 'PUT', body: { provider } })
}

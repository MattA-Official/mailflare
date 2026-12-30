<script setup lang="ts">
// The hostname that serves this domain's read-receipt pixels, so they match the sender domain.
// Ported from legacy/src/app/(admin)/domains/TrackingHostSection.tsx; the read-receipt plugin's `domains.detail` slot
// (upstream's packages/plugin-tracking/src/components/tracking-host.tsx, 0.6.0).
import type { Domain, TrackingHostResponse } from '~/types/admin/email/domains'
import { errorMessage, probeTrackingHost } from '~/utils/admin/email/domains'

const props = defineProps<{ domain: Domain }>()
const { t } = useLanguage()
const value = ref('')
const busy = ref(false)
const error = ref('')
const probe = ref<{ hostname: string, ok: boolean } | null>(null)

const { data: saved } = useAsyncData<TrackingHostResponse>(
  () => `domain-tracking-host:${props.domain.id}`,
  () => api<TrackingHostResponse>(`/api/plugins/email-tracking/domains/${props.domain.id}`).catch(() => ({ hostname: null, available: false })),
)
// The field follows the saved hostname whenever it loads or is saved.
watch(() => saved.value?.hostname, (hostname) => {
  value.value = hostname ?? ''
}, { immediate: true })

watch(() => saved.value?.hostname, async (hostname, _old, onCleanup) => {
  if (!hostname) return
  let active = true
  onCleanup(() => {
    active = false
  })
  const ok = await probeTrackingHost(hostname)
  if (active) probe.value = { hostname, ok }
})

async function save(hostname: string | null) {
  busy.value = true
  error.value = ''
  try {
    saved.value = await api<TrackingHostResponse>(`/api/plugins/email-tracking/domains/${props.domain.id}`, { method: 'PUT', body: { hostname } })
    value.value = saved.value.hostname ?? ''
  } catch (err) {
    error.value = errorMessage(err, t('domains.requestFailed'))
  } finally {
    busy.value = false
  }
}

const reachable = computed(() => {
  const hostname = saved.value?.hostname
  if (!hostname) return null
  if (probe.value?.hostname !== hostname) return 'checking'
  return probe.value.ok ? 'ok' : 'failed'
})
const ok = computed(() => !!saved.value?.hostname && reachable.value === 'ok')
const failed = computed(() => !!saved.value?.hostname && reachable.value === 'failed')
const status = computed(() => {
  const host = saved.value?.hostname
  // Nothing to report until an address is saved.
  if (!host) return null
  if (reachable.value === 'ok') return t('domains.tracking.reachable', { host })
  if (reachable.value === 'failed') return t('domains.tracking.unreachable', { host })
  return t('domains.checking')
})
// Shown as text with an edit button until clicked; the field stays until saved or cancelled.
const editing = ref(false)
const attached = ref(false)
watch(() => saved.value?.hostname, () => {
  attached.value = false
})

function cancel() {
  value.value = saved.value?.hostname ?? ''
  editing.value = false
}

async function commit() {
  const next = value.value.trim().toLowerCase()
  if (next === (saved.value?.hostname ?? '')) return cancel()
  await save(next || null)
  if (!error.value) editing.value = false
}

// Adds the saved address to the Worker as a custom domain, where this installation can.
async function attach() {
  busy.value = true
  error.value = ''
  try {
    await api(`/api/plugins/email-tracking/domains/${props.domain.id}`, { method: 'POST' })
    attached.value = true
  } catch (err) {
    error.value = errorMessage(err, t('domains.requestFailed'))
  } finally {
    busy.value = false
  }
}

const note = computed(() => (attached.value && failed.value && saved.value?.hostname ? t('domains.tracking.setupStarted', { host: saved.value.hostname }) : status.value))
// What it is, then how to set the address up.
const about = computed(() => `${t('domains.tracking.about')} ${t('domains.tracking.hostHint')}`)
</script>

<template>
  <section v-if="saved" class="flex flex-col gap-1 overflow-clip rounded-2xl">
    <ul class="rounded-md bg-elevated/60 px-5 py-2 text-sm">
      <AdminEmailDomainStatusRow :ok="ok" :title="t('domains.tracking.host')">
        <template #badge>
          <!-- Optional, so anything short of reachable is a grey mark, never a warning. -->
          <AdminEmailDomainStatusBadge :ok="ok" tone="neutral" circle />
        </template>
        <template #info>
          <UTooltip :text="about">
            <span tabindex="0" :aria-label="about" class="inline-flex text-dimmed"><UIcon name="i-lucide-info" class="size-3.5" /></span>
          </UTooltip>
        </template>
        <template v-if="!saved.available">
          {{ t('domains.tracking.migrationRequired') }}
        </template>
        <form v-else-if="editing" class="flex flex-wrap items-center gap-2" @submit.prevent="commit">
          <span class="shrink-0">{{ t('domains.tracking.hostLabel') }}</span>
          <UInput v-model="value" autofocus :aria-label="t('domains.tracking.host')" :placeholder="`mail.${domain.hostname}`" :disabled="busy" class="w-64 max-w-full" autocomplete="off" spellcheck="false" @keydown.esc="cancel" />
          <UButton type="submit" color="neutral" variant="ghost" icon="i-lucide-check" :aria-label="t('common.save')" :disabled="busy" />
          <UButton color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('common.cancel')" :disabled="busy" @click="cancel" />
        </form>
        <span v-else class="inline-flex max-w-full items-center gap-1">
          <span v-if="saved.hostname" class="min-w-0 truncate">{{ saved.hostname }}</span>
          <em v-else class="text-dimmed">{{ t('domains.emptyValue') }}</em>
          <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-pencil" :aria-label="t('domains.editCredential', { label: t('domains.tracking.host') })" :disabled="busy" @click="editing = true" />
        </span>
        <template v-if="saved.available && saved.hostname && !editing" #action>
          <UButton v-if="failed && saved.canAttach && !attached" size="sm" color="neutral" variant="outline" :loading="busy" :label="t('domains.tracking.setup')" @click="attach" />
          <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-trash-2" :aria-label="t('domains.tracking.remove')" :title="t('domains.tracking.remove')" :disabled="busy" @click="save(null)" />
        </template>
        <template v-if="note" #note>
          <p class="w-full text-right text-xs" :class="failed ? 'text-warning' : 'text-muted'">
            {{ note }}
          </p>
        </template>
      </AdminEmailDomainStatusRow>
    </ul>
    <p v-if="error" role="alert" class="rounded-md bg-elevated/60 px-5 py-4 text-sm text-error">
      {{ error }}
    </p>
  </section>
</template>

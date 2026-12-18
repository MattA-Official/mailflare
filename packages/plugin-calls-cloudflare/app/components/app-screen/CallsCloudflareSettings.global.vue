<script setup lang="ts">
// Shown on Admin -> System -> Calls while Cloudflare is the chosen provider: pick the RealtimeKit app the meetings are
// held in, or make a new one. Nothing to choose when the app comes from the CF_VIDEO_APP_ID variable.
// Ported from upstream's packages/plugin-calls-cloudflare/src/settings-screen.tsx (0.6.0).
import { useCallStrings } from '../../utils/calls-cloudflare/strings'

type Apps = { apps: { id: string, name: string }[], selected: string | null, fromEnv: boolean }

const ROUTE = '/api/plugins/calls-cloudflare'
const text = useCallStrings()
const toast = useToast()
const data = ref<Apps | null>(null)
const error = ref<string | null>(null)
const busy = ref(false)
const name = ref('')
const items = computed(() => (data.value?.apps ?? []).map(app => ({ value: app.id, label: app.name })))

onMounted(async () => {
  try {
    data.value = await api<Apps>(`${ROUTE}/apps`)
  }
  catch (caught) {
    error.value = apiErrorMessage(caught, text('join.failed'))
  }
})

async function run(action: () => Promise<Apps>) {
  busy.value = true
  error.value = null
  try {
    data.value = await action()
    toast.add({ title: text('settings.saved'), color: 'success' })
    return true
  }
  catch (caught) {
    error.value = apiErrorMessage(caught, text('join.failed'))
    return false
  }
  finally {
    busy.value = false
  }
}

function choose(appId: unknown) {
  void run(() => api<Apps>(`${ROUTE}/app`, { method: 'PUT', body: { appId: typeof appId === 'string' && appId ? appId : null } }))
}

async function create() {
  const value = name.value.trim()
  if (!value) return
  if (await run(() => api<Apps>(`${ROUTE}/apps`, { method: 'POST', body: { name: value } }))) name.value = ''
}
</script>

<template>
  <UCard :ui="{ body: 'space-y-4' }">
    <div>
      <h2 class="font-medium text-highlighted">
        {{ text('settings.title') }}
      </h2>
      <p class="text-sm text-muted">
        {{ text('settings.help') }}
      </p>
    </div>
    <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :description="error" role="alert" />
    <p v-if="!data && !error" class="text-sm text-muted">
      {{ text('settings.loading') }}
    </p>
    <UAlert v-if="data?.fromEnv" color="warning" variant="subtle" icon="i-lucide-triangle-alert" :description="text('settings.fromEnv')" />
    <template v-if="data && !data.fromEnv">
      <UFormField :label="text('settings.choose')">
        <USelect :items="items" :model-value="data.selected ?? undefined" :placeholder="text('settings.none')" :disabled="busy" @update:model-value="choose" />
      </UFormField>
      <form class="flex items-end gap-2" @submit.prevent="create">
        <UFormField :label="text('settings.create')" class="flex-1">
          <UInput v-model="name" :maxlength="60" :placeholder="text('settings.namePlaceholder')" :aria-label="text('settings.name')" />
        </UFormField>
        <UButton type="submit" :loading="busy" :disabled="!name.trim()" :label="busy ? text('settings.creating') : text('settings.createButton')" />
      </form>
    </template>
  </UCard>
</template>

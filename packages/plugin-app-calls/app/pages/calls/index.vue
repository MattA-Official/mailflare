<script setup lang="ts">
// The Calls page: start a call now, and the calls of your events and ones you started.
// Ported from upstream's packages/plugin-app-calls/src/pages/calls/page.tsx and layout.tsx (0.6.0).
import { confirmDestructive } from '~/utils/confirm-dialog'
import { deleteCall, fetchMeetings, startCall } from '../../utils/calls/calls-page'

definePageMeta({ layout: 'dashboard', nav: 'calendar' })

const { t } = useLanguage()
const { copy, copiedValue } = useCopy()
const starting = ref(false)
const deleting = ref<string | null>(null)
const actionError = ref<string | null>(null)

const { data: meetings, status, error: loadError, refresh } = useAsyncData('calls', fetchMeetings)
const error = computed(() => actionError.value ?? (loadError.value ? apiErrorMessage(loadError.value, t('videoCalls.page.loadFailed')) : null))

async function start(video: boolean) {
  starting.value = true
  actionError.value = null
  try {
    const { joinUrl } = await startCall(video)
    window.open(joinUrl, '_blank', 'noopener')
    await refresh()
  }
  catch (cause) {
    actionError.value = apiErrorMessage(cause, t('videoCalls.page.failed'))
  }
  finally {
    starting.value = false
  }
}

async function remove(id: string) {
  if (!(await confirmDestructive({ title: t('videoCalls.page.deleteTitle'), message: t('videoCalls.page.deleteMessage'), confirmLabel: t('videoCalls.page.delete') }))) return
  deleting.value = id
  actionError.value = null
  try {
    await deleteCall(id)
    await refresh()
  }
  catch (cause) {
    actionError.value = apiErrorMessage(cause, t('videoCalls.page.failed'))
  }
  finally {
    deleting.value = null
  }
}

const startItems = computed(() => [[{ label: t('videoCalls.page.startAudio'), icon: 'i-lucide-phone', onSelect: () => void start(false) }]])
</script>

<template>
  <AppPage id="calls" :title="t('videoCalls.page.title')" :description="t('videoCalls.page.description')">
    <template #actions>
      <UFieldGroup>
        <UButton icon="i-lucide-video" :loading="starting" :aria-label="t('videoCalls.page.start')" @click="start(true)">
          <span class="max-sm:hidden">{{ starting ? t('videoCalls.page.starting') : t('videoCalls.page.start') }}</span>
        </UButton>
        <UDropdownMenu :items="startItems" :content="{ align: 'end' }">
          <UButton icon="i-lucide-chevron-down" :disabled="starting" :aria-label="t('videoCalls.page.startAudio')" />
        </UDropdownMenu>
      </UFieldGroup>
    </template>

    <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :description="error" role="alert" />
    <div v-if="status === 'pending'" class="space-y-3">
      <USkeleton v-for="item in 3" :key="item" class="h-16" />
    </div>
    <UEmpty v-else-if="meetings && meetings.length === 0" icon="i-lucide-video" :title="t('videoCalls.page.empty')" variant="outline" />
    <AppList v-else-if="meetings?.length" :aria-label="t('videoCalls.page.list')">
      <AppListItem
        v-for="meeting in meetings"
        :key="meeting.id"
        :icon="meeting.video ? 'i-lucide-video' : 'i-lucide-phone'"
        :name="`${meeting.instant ? t('videoCalls.page.instant') : t('videoCalls.page.event')} · ${meeting.video ? t('videoCalls.page.modeVideo') : t('videoCalls.page.modeAudio')}`"
        :description="new Date(meeting.startsAt).toLocaleString()"
      >
        <div class="flex shrink-0 items-center gap-2">
          <UButton color="neutral" variant="outline" size="sm" :icon="copiedValue === meeting.joinUrl ? 'i-lucide-check' : 'i-lucide-copy'" :aria-label="copiedValue === meeting.joinUrl ? t('videoCalls.page.copied') : t('videoCalls.page.copy')" @click="copy(meeting.joinUrl)">
            <span class="max-sm:hidden">{{ copiedValue === meeting.joinUrl ? t('videoCalls.page.copied') : t('videoCalls.page.copy') }}</span>
          </UButton>
          <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-trash-2" :loading="deleting === meeting.id" :aria-label="t('videoCalls.page.delete')" @click="remove(meeting.id)">
            <span class="max-sm:hidden">{{ t('videoCalls.page.delete') }}</span>
          </UButton>
          <UButton size="sm" :to="meeting.joinUrl" target="_blank" external>
            {{ t('videoCalls.page.join') }}
          </UButton>
        </div>
      </AppListItem>
    </AppList>
  </AppPage>
</template>

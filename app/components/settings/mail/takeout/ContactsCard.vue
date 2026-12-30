<script setup lang="ts">
// The contacts files found in the picked Takeout files: one row each, with the photo option, Import,
// Preview and the results. Ported from upstream's src/components/settings/takeout-contacts-card.tsx.
import type { ContactSource } from '#lib/import/takeout-data-types'
import { readTakeoutSource } from '#lib/import/takeout-data-utils'
import type { ContactPost, ContactPostResult, ContactRunNotice } from '#lib/import/takeout-contacts-types'
import { ContactsFileError, importContactsBytes, parseRetryAfter, previewContactsBytes } from '#lib/import/takeout-contacts-utils'
import type { ContactRunProgress, ContactRunResult } from '~/types/settings/takeout-cards'
import { uploadContactAvatar } from '~/utils/contacts/contact-utils'
import { contactsTone, isAddressBookOwner } from '~/utils/settings/mail/takeout-contacts-card'
import { useLeaveGuard } from '~/utils/settings/mail/takeout-run'

const props = defineProps<{ sources: ContactSource[] }>()
const { t } = useLanguage()
const { selectedMailbox } = useSelectedMailbox()
const user = useCurrentUser()

const post: ContactPost = async (body, signal) => {
  const response = await authFetch('/api/import/contacts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  return { status: response.status, retryAfterMs: parseRetryAfter(response.headers.get('Retry-After')), data: (await response.json().catch(() => ({ error: `HTTP ${response.status}` }))) as ContactPostResult['data'] }
}

// A delegate of a shared mailbox gets 404 from the import route, so the buttons are off for them.
const ownsBook = computed(() => isAddressBookOwner(selectedMailbox.value, user.value?.id))
const mailbox = computed(() => selectedMailbox.value ? `${selectedMailbox.value.localPart}@${selectedMailbox.value.hostname}` : null)
// The parent remounts this card for every scan, so every file starts included.
const included = reactive<Record<string, boolean>>(Object.fromEntries(props.sources.map(source => [source.id, true])))
const photos = ref(true)
const progress = ref<ContactRunProgress | null>(null)
const results = ref<ContactRunResult[]>([])
const error = ref<string | null>(null)
const announce = ref('')
const running = computed(() => progress.value !== null)
const controller = useLeaveGuard(running)
const chosen = computed(() => props.sources.filter(source => included[source.id]))
const canStart = computed(() => chosen.value.length > 0 && !running.value && !!selectedMailbox.value && ownsBook.value)
const hasVcard = computed(() => props.sources.some(source => source.kind === 'vcard'))

const notice = (item: ContactRunNotice) => typeof item === 'string' ? item : t(item.key, item.params)

async function start(mode: 'import' | 'preview') {
  const target = selectedMailbox.value
  if (!canStart.value || !target) return
  const mailboxId = target.id
  error.value = null
  results.value = []
  const run = new AbortController()
  controller.value = run
  const collected: ContactRunResult[] = []
  let failed = false
  try {
    for (const [index, source] of chosen.value.entries()) {
      const base = { mode, label: source.label, index: index + 1, count: chosen.value.length, done: 0, total: 0 }
      progress.value = base
      announce.value = t('importPage.takeoutReading', { source: source.label, index: index + 1, count: chosen.value.length })
      const bytes = await readTakeoutSource(source)
      const onProgress = (done: number, total: number) => { progress.value = { ...base, done, total } }
      const summary = mode === 'import'
        ? await importContactsBytes(bytes, source.kind, { mailboxId, photos: photos.value }, { post, uploadPhoto: (address, file) => uploadContactAvatar(mailboxId, address, file), signal: run.signal, onProgress })
        : await previewContactsBytes(bytes, source.kind, { signal: run.signal, onProgress })
      collected.push({ id: source.id, label: source.label, mode, photos: photos.value && source.kind === 'vcard', summary })
      results.value = [...collected]
      if (summary.aborted || summary.rateLimited) break
    }
  } catch (caught) {
    failed = true
    if (!run.signal.aborted) error.value = caught instanceof ContactsFileError ? t(caught.key) : caught instanceof Error ? caught.message : String(caught)
  } finally {
    announce.value = failed && !run.signal.aborted
      ? ''
      : t(run.signal.aborted || collected.some(item => item.summary.aborted) ? 'importPage.takeoutStopped' : collected.some(item => item.summary.rateLimited) ? 'importPage.takeoutDataRateLimited' : 'importPage.takeoutDataFinished')
    controller.value = null
    progress.value = null
  }
}

const percent = computed(() => progress.value && progress.value.total > 0 ? Math.min(100, Math.round((progress.value.done / progress.value.total) * 100)) : 0)
</script>

<template>
  <form class="space-y-4" @submit.prevent="start('import')">
    <fieldset class="space-y-2" :disabled="running">
      <legend class="text-sm font-medium text-highlighted">{{ t('importPage.takeoutDataContacts') }}</legend>
      <ul class="divide-y divide-default rounded-lg border border-default">
        <li v-for="source in sources" :key="source.id" class="p-3">
          <UCheckbox v-model="included[source.id]" :label="source.label" :ui="{ label: 'break-all' }" />
        </li>
      </ul>
      <UAlert v-if="mailbox && !ownsBook" role="status" color="warning" variant="subtle" :description="t('importPage.takeoutDataContactsOwnerOnly', { mailbox })" />
      <p v-else-if="mailbox" class="text-xs text-muted">{{ t('importPage.takeoutDataContactsTo', { mailbox }) }}</p>
      <UAlert v-else role="status" color="warning" variant="subtle" :description="t('importPage.selectMailboxFirst')" />
      <p class="text-xs text-muted">{{ t('importPage.takeoutDataContactsNote') }} {{ t('importPage.takeoutDataContactsNoteInfo') }}</p>
    </fieldset>
    <UCheckbox v-if="hasVcard" v-model="photos" :disabled="running" :label="t('importPage.takeoutDataPhotos')" />
    <p class="text-xs text-muted">{{ t('importPage.takeoutKeepOpen') }}</p>
    <div class="flex flex-wrap gap-2">
      <UButton type="submit" icon="i-lucide-upload" :disabled="!canStart" :label="progress?.mode === 'import' ? t('import.importing') : t('importPage.takeoutStart')" />
      <UButton type="button" color="neutral" variant="outline" :disabled="!canStart" :label="t('importPage.takeoutPreview')" @click="start('preview')" />
      <UButton v-if="running" type="button" color="neutral" variant="outline" :label="t('importPage.takeoutStop')" @click="controller?.abort()" />
    </div>
    <p class="sr-only" role="status">{{ announce }}</p>
    <SettingsMailTakeoutProgress
      v-if="progress"
      :label="t('importPage.takeoutReading', { source: progress.label, index: progress.index, count: progress.count })"
      :count="t('importPage.takeoutDataContactsProgress', { done: progress.done, total: progress.total })"
      :percent="percent"
    />
    <SettingsMailTakeoutResults v-if="results.length > 0" :tone="contactsTone(results)">
      <div v-for="{ id, label, mode, photos: withPhotos, summary } in results" :key="id" class="space-y-1">
        <p class="break-all font-medium">{{ label }}</p>
        <p v-if="summary.aborted" class="text-xs">{{ t('importPage.takeoutStopped') }}</p>
        <p v-if="summary.rateLimited" class="text-xs font-medium">{{ t('importPage.takeoutDataRateLimited') }}</p>
        <p>
          {{ mode === 'import'
            ? t('importPage.takeoutDataContactsCounts', { created: summary.created, updated: summary.updated, unchanged: summary.unchanged })
            : t('importPage.takeoutDataContactsPreviewResult', { cards: summary.cards, withEmail: summary.withEmail, noEmail: summary.noEmail }) }}
        </p>
        <p v-if="summary.noEmail > 0" class="text-xs">{{ t('importPage.takeoutDataNoEmail', { count: summary.noEmail, names: summary.noEmailNames.join(', ') || '-' }) }}</p>
        <p v-if="mode === 'import' && withPhotos && (summary.photosUploaded > 0 || summary.photosFailed > 0)" class="text-xs">
          {{ t('importPage.takeoutDataPhotosResult', { uploaded: summary.photosUploaded, failed: summary.photosFailed }) }}
        </p>
        <div v-if="summary.failed > 0 || summary.errors.length > 0" class="text-xs font-medium">
          <p v-if="summary.failed > 0">{{ t('importPage.takeoutDataContactsFailed', { count: summary.failed }) }}</p>
          <ul class="mt-1 list-disc space-y-0.5 pl-5">
            <li v-for="(item, index) in summary.errors" :key="index" class="break-words">{{ notice(item) }}</li>
          </ul>
        </div>
      </div>
    </SettingsMailTakeoutResults>
    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />
  </form>
</template>

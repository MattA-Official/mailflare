<script setup lang="ts">
// The calendars found in the picked Takeout files: one row each, with options, Import, Preview and the
// results. Ported from upstream's src/components/settings/takeout-calendar-card.tsx.
import { isIcsAddress } from '#lib/calendar/ics'
import { folderColorKeys } from '#lib/folders/color-keys'
import { FOLDER_COLOR_OPTIONS, FOLDER_COLOR_VALUES } from '#lib/folders/colors'
import type { CalendarPost, CalendarPostResult } from '#lib/import/takeout-calendar-types'
import { importCalendarBytes, parseRetryAfter, previewCalendarBytes } from '#lib/import/takeout-calendar-utils'
import type { CalendarSource } from '#lib/import/takeout-data-types'
import { readTakeoutSource } from '#lib/import/takeout-data-utils'
import { getUserTimeZone } from '#lib/time/utils'
import type { CalendarRowState, CalendarRunProgress, CalendarRunResult } from '~/types/settings/takeout-cards'
import { radioTarget, resultTone } from '~/utils/settings/mail/takeout-calendar-card'
import { useLeaveGuard } from '~/utils/settings/mail/takeout-run'

const props = defineProps<{ sources: CalendarSource[] }>()
const { t } = useLanguage()

const post: CalendarPost = async (body, signal) => {
  const response = await authFetch('/api/import/calendar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  return { status: response.status, retryAfterMs: parseRetryAfter(response.headers.get('Retry-After')), data: (await response.json().catch(() => ({ error: `HTTP ${response.status}` }))) as CalendarPostResult['data'] }
}

// The parent remounts this card for every scan: the colours cycle and a file named after a Google
// address prefills it.
const rows = reactive<Record<string, CalendarRowState>>(Object.fromEntries(props.sources.map((source, index) => [source.id, {
  included: true,
  color: FOLDER_COLOR_VALUES[index % FOLDER_COLOR_VALUES.length]!,
  googleAddress: isIcsAddress(source.label) ? source.label : ''
}])))
const reminders = ref(true)
const skipDeclined = ref(true)
const progress = ref<CalendarRunProgress | null>(null)
const results = ref<CalendarRunResult[]>([])
const error = ref<string | null>(null)
// What a screen reader hears: one message when each calendar starts and one when the run ends.
const announce = ref('')
const running = computed(() => progress.value !== null)
const chosen = computed(() => props.sources.filter(source => rows[source.id]?.included))
const controller = useLeaveGuard(running)

function onColorKeys(event: KeyboardEvent, id: string) {
  const radios = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role=radio]')]
  const index = radios.indexOf(event.target as HTMLButtonElement)
  const next = index < 0 ? null : radioTarget(event.key, index, radios.length)
  if (next === null) return
  event.preventDefault()
  radios[next]!.focus()
  rows[id]!.color = FOLDER_COLOR_OPTIONS[next]!.value
}

async function start(mode: 'import' | 'preview') {
  if (chosen.value.length === 0 || running.value) return
  error.value = null
  results.value = []
  const run = new AbortController()
  controller.value = run
  const collected: CalendarRunResult[] = []
  let failed = false
  try {
    for (const [index, source] of chosen.value.entries()) {
      const row = rows[source.id]!
      const base = { mode, label: source.label, index: index + 1, count: chosen.value.length, done: 0, total: 0 }
      progress.value = base
      announce.value = t('importPage.takeoutReading', { source: source.label, index: index + 1, count: chosen.value.length })
      const bytes = await readTakeoutSource(source)
      const settings = { name: source.label.slice(0, 120), color: row.color, googleAddress: row.googleAddress.trim(), reminders: reminders.value, skipDeclined: skipDeclined.value }
      const onProgress = (done: number, total: number) => { progress.value = { ...base, done, total } }
      const summary = mode === 'import'
        ? await importCalendarBytes(bytes, settings, { post, signal: run.signal, onProgress })
        : await previewCalendarBytes(bytes, settings, getUserTimeZone(), { signal: run.signal, onProgress })
      collected.push({ id: source.id, label: source.label, mode, summary })
      results.value = [...collected]
      if (summary.aborted || summary.rateLimited) break
    }
  } catch (caught) {
    failed = true
    if (!run.signal.aborted) error.value = caught instanceof Error ? caught.message : String(caught)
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
      <legend class="text-sm font-medium text-highlighted">{{ t('importPage.takeoutDataCalendars') }}</legend>
      <ul class="divide-y divide-default rounded-lg border border-default">
        <li v-for="source in sources" :key="source.id" class="grid gap-3 p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,16rem)] md:items-center">
          <div class="space-y-2">
            <UCheckbox v-model="rows[source.id]!.included" :label="source.label" :ui="{ label: 'break-all' }" />
            <div
              role="radiogroup"
              :aria-label="t('importPage.takeoutDataColorFor', { name: source.label })"
              class="flex flex-wrap items-center gap-1.5 pl-6"
              @keydown="onColorKeys($event, source.id)"
            >
              <button
                v-for="option in FOLDER_COLOR_OPTIONS"
                :key="option.value"
                type="button"
                role="radio"
                :aria-label="t(folderColorKeys[option.value as keyof typeof folderColorKeys])"
                :title="t(folderColorKeys[option.value as keyof typeof folderColorKeys])"
                :aria-checked="rows[source.id]!.color === option.value"
                :tabindex="rows[source.id]!.color === option.value ? 0 : -1"
                class="size-7 rounded-full border-2 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:hover:scale-100"
                :class="rows[source.id]!.color === option.value ? 'border-inverted ring-2 ring-accented ring-offset-2' : 'border-transparent'"
                :style="{ backgroundColor: option.value }"
                @click="rows[source.id]!.color = option.value"
              />
            </div>
          </div>
          <UInput
            v-model="rows[source.id]!.googleAddress"
            type="email"
            :aria-label="t('importPage.takeoutDataAddressFor', { name: source.label })"
            :placeholder="t('importPage.takeoutDataAddress')"
            autocomplete="off"
          />
        </li>
      </ul>
      <p class="text-xs text-muted">{{ t('importPage.takeoutDataAddressHint') }}</p>
    </fieldset>
    <div class="grid gap-2 sm:grid-cols-2">
      <UCheckbox v-model="reminders" :disabled="running" :label="t('importPage.takeoutDataReminders')" />
      <UCheckbox v-model="skipDeclined" :disabled="running" :label="t('importPage.takeoutDataSkipDeclined')" />
    </div>
    <p class="text-xs text-muted">{{ t('importPage.takeoutKeepOpen') }}</p>
    <div class="flex flex-wrap gap-2">
      <UButton type="submit" icon="i-lucide-upload" :disabled="chosen.length === 0 || running" :label="progress?.mode === 'import' ? t('import.importing') : t('importPage.takeoutStart')" />
      <UButton type="button" color="neutral" variant="outline" :disabled="chosen.length === 0 || running" :label="t('importPage.takeoutPreview')" @click="start('preview')" />
      <UButton v-if="running" type="button" color="neutral" variant="outline" :label="t('importPage.takeoutStop')" @click="controller?.abort()" />
    </div>
    <p class="sr-only" role="status">{{ announce }}</p>
    <SettingsMailTakeoutProgress
      v-if="progress"
      :label="t('importPage.takeoutReading', { source: progress.label, index: progress.index, count: progress.count })"
      :count="t('importPage.takeoutDataProgress', { done: progress.done, total: progress.total })"
      :percent="percent"
    />
    <SettingsMailTakeoutResults v-if="results.length > 0" :tone="resultTone(results)">
      <div v-for="{ id, label, mode, summary } in results" :key="id" class="space-y-1">
        <p class="break-all font-medium">{{ label }}</p>
        <p v-if="summary.aborted" class="text-xs">{{ t('importPage.takeoutStopped') }}</p>
        <p v-if="summary.rateLimited" class="text-xs font-medium">{{ t('importPage.takeoutDataRateLimited') }}</p>
        <p>
          {{ mode === 'import'
            ? t('importPage.takeoutDataCounts', { imported: summary.imported, skipped: summary.skipped })
            : t('importPage.takeoutDataPreviewResult', { events: summary.events, series: summary.series }) }}
        </p>
        <p v-if="summary.simplified > 0" class="text-xs">{{ t('importPage.takeoutDataSimplified', { count: summary.simplified }) }}</p>
        <p v-if="summary.guessedZone > 0" class="text-xs">{{ t('importPage.takeoutDataGuessedZone', { count: summary.guessedZone }) }}</p>
        <div v-if="summary.failed > 0" class="text-xs font-medium">
          <p>{{ t('importPage.takeoutDataFailed', { count: summary.failed }) }}</p>
          <ul class="mt-1 list-disc space-y-0.5 pl-5">
            <li v-for="(item, index) in summary.errors" :key="`${index}-${item}`" class="break-words">{{ item }}</li>
          </ul>
        </div>
      </div>
    </SettingsMailTakeoutResults>
    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />
  </form>
</template>

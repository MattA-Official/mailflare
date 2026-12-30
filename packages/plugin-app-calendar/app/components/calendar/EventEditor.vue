<script setup lang="ts">
import { readStoredAttendees } from '../../../src/system/lib/calendar/stored-attendees'
// Create/edit dialog for a calendar event, including the save and delete requests.
// Ported from the editor half of legacy/src/app/(calendar)/calendar/page.tsx.
import { confirmDestructive } from '~/utils/confirm-dialog'
import { formatUserDate, getUserTimeZone, parseUserDateTimeLocal } from '#lib/time/utils'
import { normalizeCalendarColor } from '#lib/calendar/colors'
import { REMINDER_MINUTE_OPTIONS } from '#lib/calendar/reminder-utils'
import { DEFAULT_REPEAT_DAYS, parseCalendarRepeatDays } from '#lib/calendar/recurrence'
import { DEFAULT_FOLDER_COLOR, FOLDER_COLOR_OPTIONS } from '#lib/folders/colors'
import { folderColorKeys } from '#lib/folders/color-keys'
import type { TranslationKey } from '#lib/i18n/types'
import type { CalendarRepeat } from '#lib/calendar/types'
import type { CalendarEvent, CalendarMailbox } from '~/types/calendar'
import { addDays, calendarAnchorDay, defaultCalendarStart, expandCalendarEvents, isAllDay, eventEndAfterMinutes, formatLocalDateTime, rescheduleCalendarOccurrence, WEEKDAY_OPTIONS } from '~/utils/calendar/calendar'
import type { CalendarOccurrenceOverride, CalendarOccurrenceResponse } from '~/utils/calendar/calendar'

const props = defineProps<{
  mailbox: CalendarMailbox | null
  /** Moved occurrences by series id, from the events response. */
  overrides?: Map<string, CalendarOccurrenceOverride[]>
  /** Per-occurrence guest replies by series or occurrence id. */
  occurrenceResponses?: Record<string, CalendarOccurrenceResponse[]>
}>()
const emit = defineEmits<{ saved: [] }>()

const open = defineModel<boolean>('open', { default: false })
const { t } = useLanguage()
// Invitations go out by email, so guests are offered only while the account can use Email.
const { isVisible } = useVisibleApps()
const canInvite = computed(() => isVisible('app-email'))
const toast = useToast()

const editing = shallowRef<CalendarEvent | null>(null)
const title = ref('')
const color = ref<string>(DEFAULT_FOLDER_COLOR)
const repeat = ref<CalendarRepeat>('none')
const repeatDays = ref<number[]>([...DEFAULT_REPEAT_DAYS])
const repeatInterval = ref(1)
const repeatWeekday = ref<number | null>(null)
const repeatWeek = ref<number | null>(null)
const monthlyMode = ref<'day' | 'weekday'>('day')
// When the repeat stops: "never", on a date (the last day, inclusive) or after a number of occurrences.
const endsMode = ref<'never' | 'on' | 'after'>('never')
const endsOn = ref('')
const endsAfter = ref(12)
// An edit leaves the end alone unless the user changed it, so a series ended elsewhere keeps its end.
const endsTouched = ref(false)
const reminderMinutes = ref<number | null>(null)
const startsAt = ref('')
// For an all-day event, both fields hold dates (with T00:00), and the end is the last day, inclusive.
const endsAt = ref('')
const allDay = ref(false)
const durationOptionsOpen = ref(false)
const guests = ref<string[]>([])
const location = ref('')
const description = ref('')
const pending = ref<'save' | 'delete' | null>(null)
// "Add a video call" (the Calls app): offered for a new event once Calls is on and an administrator chose a provider.
// Ported from upstream's packages/plugin-app-calendar/src/pages/(calendar)/calendar/video-call.tsx (0.6.0).
const videoReady = ref(false)
const videoCall = ref(false)
// One id per attempt to save the event, kept across retries of that same save, so a retry gives one event and one room.
let videoRequestId: string | null = null
async function checkVideoCalls() {
  // A 404 means the app is off or not in this build: no option, no error.
  videoReady.value = await api<{ ready: boolean }>('/api/calls/status').then(body => body.ready === true, () => false)
}
// Answers guests sent back to an invitation from this calendar.
const guestReplies = computed(() => {
  try {
    const responses = JSON.parse(editing.value?.attendeeResponses || '{}') as Record<string, string>
    return Object.entries(responses).map(([email, status]) => `${email} ${t(`calendar.guestResponse.${status}` as TranslationKey)}`).join(', ')
  }
  catch {
    return ''
  }
})

// Replies to single occurrences of a recurring invitation; for an occurrence, only its own.
const occurrenceReplies = computed(() => {
  const event = editing.value
  if (!event) return ''
  const separator = event.id.lastIndexOf('@')
  const seriesId = separator > 0 ? event.id.slice(0, separator) : event.id
  const list = [...(props.occurrenceResponses?.[seriesId] ?? []), ...(separator < 0 ? [] : props.occurrenceResponses?.[event.id] ?? [])]
  const occurrenceMs = separator > 0 ? Number(event.id.slice(separator + 1)) : null
  const relevant = occurrenceMs != null && Number.isSafeInteger(occurrenceMs) ? list.filter(item => item.occurrenceMs === occurrenceMs) : list
  return relevant.map((item) => {
    const day = formatUserDate(new Date(item.occurrenceMs), { month: 'short', day: 'numeric' })
    return `${day}: ${item.guest} ${t(`calendar.guestResponse.${item.status}` as TranslationKey)}`
  }).join(', ')
})

function overridesFor(event: CalendarEvent) {
  const seriesId = event.id.includes('@') ? event.id.slice(0, event.id.lastIndexOf('@')) : event.id
  return props.overrides?.get(seriesId) ?? props.overrides?.get(event.id)
}
defineExpose({ openNew, openEdit, remove, overridesFor })

const NO_REMINDER = 'none'
const reminderItems = computed(() => [
  { label: t('calendar.reminder.none'), value: NO_REMINDER },
  ...REMINDER_MINUTE_OPTIONS.map(minutes => ({ label: t(`calendar.reminder.m${minutes}` as TranslationKey), value: String(minutes) })),
])
const reminderValue = computed({
  get: () => reminderMinutes.value === null ? NO_REMINDER : String(reminderMinutes.value),
  set: (value: string) => { reminderMinutes.value = value === NO_REMINDER ? null : Number(value) },
})
// "custom" is a rule set in another app: offered only to keep it, never to choose.
const repeatItems = computed(() => [
  ...(['none', 'daily', 'weekly', 'monthly', 'yearly', 'weekdays'] as const).map(value => ({ label: t(`calendar.repeat.${value}`), value: value as string })),
  ...(editing.value?.repeat === 'custom' ? [{ label: t('calendar.repeat.custom'), value: 'custom' as string }] : []),
  { label: t('calendar.repeat.customEdit'), value: '__custom' },
])
const endsModeItems = computed(() => [
  { label: t('calendar.customRepeat.never'), value: 'never' },
  { label: t('calendar.customRepeat.on'), value: 'on' },
  { label: t('calendar.customRepeat.after'), value: 'after' },
])
const customUnitItems = computed(() => (['daily', 'weekly', 'monthly', 'yearly'] as const).map(value => ({ label: t(`calendar.intervalUnit.${value}`), value })))
const monthlyModeItems = computed(() => (['day', 'weekday'] as const).map(value => ({ label: t(`calendar.monthlyMode.${value}`), value })))
const repeatWeekItems = computed(() => (['1', '2', '3', '4', '5', 'last'] as const).map(value => ({ label: t(`calendar.repeatWeek.${value}`), value: value === 'last' ? -1 : Number(value) })))
const repeatWeekdayItems = computed(() => WEEKDAY_OPTIONS.map(day => ({ label: t(`weekday.${day}` as TranslationKey), value: day as number })))

// Upstream 08c95b08: "Custom…" in the repeat menu opens a dialog for the interval, the monthly mode and the end.
type CustomUnit = 'daily' | 'weekly' | 'monthly' | 'yearly'
const CUSTOM_PICK = '__custom'
const customOpen = ref(false)
const customDraft = reactive({ unit: 'weekly' as CustomUnit, interval: 1, mode: 'day' as 'day' | 'weekday', week: 1, weekday: 1, ends: 'never' as 'never' | 'on' | 'after', endsOn: '', endsAfter: 12 })
const isCustomUnit = (value: CalendarRepeat): value is CustomUnit => value === 'daily' || value === 'weekly' || value === 'monthly' || value === 'yearly'
// A plain repeat with a shape the menu's own entries cannot say shows as "Custom…".
const hasCustomShape = computed(() => isCustomUnit(repeat.value) && (repeatInterval.value > 1 || (repeat.value === 'monthly' && monthlyMode.value === 'weekday') || endsMode.value !== 'never'))
const clampCount = (value: number | null | undefined) => Number.isInteger(value) ? Math.min(999, Math.max(1, value as number)) : 1
const repeatSelectValue = computed({
  get: () => hasCustomShape.value ? CUSTOM_PICK : repeat.value,
  set: (value: string) => {
    if (value === CUSTOM_PICK) return openCustomRepeat()
    repeat.value = value as CalendarRepeat
    if (value === 'custom') return
    repeatInterval.value = 1
    monthlyMode.value = 'day'
    endsMode.value = 'never'
    endsTouched.value = true
  },
})
const customEndsOnValue = computed({
  get: () => customDraft.endsOn ? `${customDraft.endsOn}T00:00` : '',
  set: (value: string) => { customDraft.endsOn = value.slice(0, 10) },
})

function openCustomRepeat() {
  const anchor = parsedStart.value
  const unit = isCustomUnit(repeat.value) ? repeat.value : 'weekly'
  Object.assign(customDraft, {
    unit,
    interval: unit === repeat.value ? repeatInterval.value : 1,
    mode: monthlyMode.value,
    week: repeatWeek.value ?? 1,
    weekday: repeatWeekday.value ?? anchor?.getDay() ?? 1,
    ends: endsMode.value,
    endsOn: endsOn.value || (anchor ? formatLocalDateTime(addDays(anchor, 365)).slice(0, 10) : ''),
    endsAfter: endsAfter.value,
  })
  customOpen.value = true
}

function applyCustomRepeat() {
  repeat.value = customDraft.unit
  repeatInterval.value = clampCount(customDraft.interval)
  const nth = customDraft.unit === 'monthly' && customDraft.mode === 'weekday'
  monthlyMode.value = nth ? 'weekday' : 'day'
  if (nth) {
    repeatWeek.value = customDraft.week
    repeatWeekday.value = customDraft.weekday
  }
  endsMode.value = customDraft.ends
  endsOn.value = customDraft.endsOn
  endsAfter.value = clampCount(customDraft.endsAfter)
  endsTouched.value = true
  customOpen.value = false
}
const nthWeekday = computed(() => repeat.value === 'monthly' && monthlyMode.value === 'weekday')

const durationPresets = [15, 30, 60, 1440] as const

const atMidnight = (value: string) => `${value.slice(0, 10)}T00:00`
const parsedStart = computed(() => parseUserDateTimeLocal(allDay.value ? atMidnight(startsAt.value) : startsAt.value))
// An all-day event ends at midnight after its last day.
const parsedEnd = computed(() => {
  if (!allDay.value) return parseUserDateTimeLocal(endsAt.value)
  const lastDay = parseUserDateTimeLocal(atMidnight(endsAt.value))
  return lastDay ? addDays(lastDay, 1) : null
})
const canSave = computed(() => Boolean(title.value.trim() && parsedStart.value && parsedEnd.value && parsedEnd.value > parsedStart.value && !(repeat.value === 'weekdays' && repeatDays.value.length === 0) && !(nthWeekday.value && (repeatWeekday.value == null || repeatWeek.value == null)) && pending.value !== 'save'))

function senderAddress() {
  const mailbox = props.mailbox
  return mailbox?.senderAddresses?.[0] ?? (mailbox ? `${mailbox.localPart}@${mailbox.hostname}` : '')
}

/** With `wholeDays`, an all-day event from the day of `startAt` to the day of `endAt`, inclusive. */
function openNew(day: Date, startAt?: Date, endAt?: Date, wholeDays = false) {
  const start = startAt ? new Date(startAt) : defaultCalendarStart(day)
  const end = endAt && (wholeDays ? endAt >= start : endAt > start) ? new Date(endAt) : new Date(start.getTime() + 60 * 60_000)
  editing.value = null
  allDay.value = wholeDays
  title.value = ''
  color.value = DEFAULT_FOLDER_COLOR
  repeat.value = 'none'
  repeatDays.value = [...DEFAULT_REPEAT_DAYS]
  repeatInterval.value = 1
  repeatWeekday.value = null
  repeatWeek.value = null
  monthlyMode.value = 'day'
  resetEnds(null)
  reminderMinutes.value = null
  guests.value = []
  location.value = ''
  description.value = ''
  videoCall.value = false
  videoRequestId = null
  void checkVideoCalls()
  startsAt.value = wholeDays ? atMidnight(formatLocalDateTime(start)) : formatLocalDateTime(start)
  endsAt.value = wholeDays ? atMidnight(formatLocalDateTime(end)) : formatLocalDateTime(end)
  durationOptionsOpen.value = false
  open.value = true
}

function openEdit(event: CalendarEvent) {
  editing.value = event
  title.value = event.title
  color.value = normalizeCalendarColor(event.color)
  repeat.value = event.repeat
  reminderMinutes.value = event.reminderMinutes ?? null
  repeatDays.value = event.repeat === 'weekdays' ? parseCalendarRepeatDays(event.repeatDays) : [...DEFAULT_REPEAT_DAYS]
  const interval = event.repeatInterval
  repeatInterval.value = typeof interval === 'number' && Number.isInteger(interval) && interval >= 1 && interval <= 999 ? interval : 1
  const hasNth = event.repeat === 'monthly' && event.repeatWeekday != null && event.repeatWeek != null
  monthlyMode.value = hasNth ? 'weekday' : 'day'
  repeatWeekday.value = hasNth ? event.repeatWeekday ?? null : null
  repeatWeek.value = hasNth ? event.repeatWeek ?? null : null
  resetEnds(event)
  location.value = event.location ?? ''
  description.value = event.description ?? ''
  allDay.value = isAllDay(event)
  startsAt.value = formatLocalDateTime(new Date(event.startsAt))
  // An all-day event shows its last day, the one before it ends.
  endsAt.value = allDay.value ? atMidnight(formatLocalDateTime(new Date(new Date(event.endsAt).getTime() - 1))) : formatLocalDateTime(new Date(event.endsAt))
  durationOptionsOpen.value = false
  const attendees: string[] = readStoredAttendees(event.attendees)
  guests.value = attendees.map(entry => entry.trim()).filter(Boolean)
  open.value = true
}

// Turning all-day on keeps the dates; turning it off gives the first day the usual hour-long slot.
function setAllDay(value: boolean) {
  allDay.value = value
  durationOptionsOpen.value = false
  if (value) {
    startsAt.value = atMidnight(startsAt.value)
    endsAt.value = atMidnight(endsAt.value < startsAt.value ? startsAt.value : endsAt.value)
    return
  }
  const day = parseUserDateTimeLocal(atMidnight(startsAt.value))
  if (!day) return
  const start = defaultCalendarStart(day)
  startsAt.value = formatLocalDateTime(start)
  endsAt.value = formatLocalDateTime(new Date(start.getTime() + 60 * 60_000))
}

function resetEnds(event: CalendarEvent | null) {
  // repeatUntil is exclusive: the series ends at midnight after its last day.
  const until = event?.repeatUntil && event.repeat !== 'custom' ? new Date(event.repeatUntil) : null
  endsMode.value = until ? 'on' : 'never'
  endsOn.value = until ? formatLocalDateTime(new Date(until.getTime() - 1)).slice(0, 10) : ''
  endsAfter.value = 12
  endsTouched.value = false
}

/** When the repeat stops (exclusive): undefined leaves a rule set elsewhere alone, null means it never stops, a bad choice is "invalid". */
function repeatEnd(start: Date, end: Date, interval: number, week: number | null, weekday: number | null, anchorDay: number | null): Date | null | undefined | 'invalid' {
  if (repeat.value === 'custom') return undefined
  if (repeat.value === 'none') return null
  if (!endsTouched.value) return undefined
  if (endsMode.value === 'never') return null
  if (endsMode.value === 'on') {
    const [year, month, day] = endsOn.value.split('-').map(Number)
    if (!year || !month || !day) return 'invalid'
    const next = parseUserDateTimeLocal(`${new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)}T00:00`)
    return next && next > start ? next : 'invalid'
  }
  const count = Math.min(999, Math.max(1, endsAfter.value))
  const series = { ...(editing.value ?? {}), id: 'ends-after', startsAt: start.toISOString(), endsAt: end.toISOString(), repeat: repeat.value, repeatDays: JSON.stringify(repeatDays.value), repeatInterval: interval, repeatWeekday: week == null ? null : weekday, repeatWeek: week, repeatAnchorDay: anchorDay, repeatUntil: null, rrule: null, excludedOccurrences: '[]', responseStatus: null } as unknown as CalendarEvent
  const limit = new Date(start.getTime() + 400 * 366 * 86_400_000)
  const starts = expandCalendarEvents([series], start, limit).map(occurrence => new Date(occurrence.startsAt))
  return starts.length >= count ? new Date(starts[count - 1]!.getTime() + 1) : null
}

function sameDay(a: Date, b: Date) {
  return formatLocalDateTime(a).slice(0, 10) === formatLocalDateTime(b).slice(0, 10)
}

function toggleRepeatDay(day: number) {
  repeatDays.value = repeatDays.value.includes(day) ? repeatDays.value.filter(value => value !== day) : [...repeatDays.value, day].sort((a, b) => a - b)
}

async function save() {
  pending.value = 'save'
  try {
    const event = editing.value
    const keepTimes = event && !allDay.value && !isAllDay(event)
    const editedStart = keepTimes && startsAt.value === formatLocalDateTime(new Date(event.startsAt)) ? new Date(event.startsAt) : parsedStart.value
    const editedEnd = keepTimes && endsAt.value === formatLocalDateTime(new Date(event.endsAt)) ? new Date(event.endsAt) : parsedEnd.value
    if (!editedStart || !editedEnd || editedEnd <= editedStart) {
      toast.add({ title: t('calendar.invalidTimes'), color: 'error' })
      return
    }
    const movingToPast = Boolean(event && event.repeat !== 'none' && editedStart.getTime() < Date.now() && editedStart.getTime() !== new Date(event.startsAt).getTime())
    // A custom repeat that stays custom is edited as a whole series (it cannot be split), so the edit moves the series by the same amount.
    const keepsCustom = event?.repeat === 'custom' && repeat.value === 'custom'
    const effectiveFrom = event && event.repeat !== 'none' && !movingToPast && !keepsCustom ? new Date() : null
    let savedStart = editedStart
    let savedEnd = editedEnd
    if (event && keepsCustom && !movingToPast) {
      if (!sameDay(editedStart, new Date(event.startsAt))) {
        toast.add({ title: t('calendar.repeat.customDayLocked'), color: 'error' })
        return
      }
      const shift = editedStart.getTime() - new Date(event.startsAt).getTime()
      const seriesStart = new Date(event.seriesStartsAt ?? event.startsAt).getTime()
      savedStart = new Date(seriesStart + shift)
      savedEnd = new Date(seriesStart + shift + editedEnd.getTime() - editedStart.getTime())
    }
    if (event && effectiveFrom) {
      const next = rescheduleCalendarOccurrence(event, editedStart, editedEnd, effectiveFrom, overridesFor(event))
      if (!next) {
        toast.add({ title: t('calendar.noFuture'), color: 'error' })
        return
      }
      savedStart = next.startsAt
      savedEnd = next.endsAt
    }
    const interval = Number.isInteger(repeatInterval.value) ? Math.min(999, Math.max(1, repeatInterval.value)) : 1
    // Mirrors the server: nth-weekday fields are monthly-only and both-or-null.
    const weekday = nthWeekday.value ? repeatWeekday.value : null
    const week = nthWeekday.value ? repeatWeek.value : null
    if (nthWeekday.value && (weekday == null || week == null)) {
      toast.add({ title: t('calendar.saveFailed'), color: 'error' })
      return
    }
    const repeatAnchorDay = event?.repeat === 'monthly' && startsAt.value.slice(0, 10) === formatLocalDateTime(new Date(event.startsAt)).slice(0, 10)
      ? event.repeatAnchorDay ?? calendarAnchorDay(event, new Date(event.seriesStartsAt ?? event.startsAt))
      : calendarAnchorDay(event, editedStart)
    const repeatUntil = repeatEnd(savedStart, savedEnd, interval, week, weekday, repeatAnchorDay)
    if (repeatUntil === 'invalid') {
      toast.add({ title: t('calendar.customRepeat.endInvalid'), color: 'error' })
      return
    }
    const withVideo = !event && videoReady.value && videoCall.value
    if (withVideo) videoRequestId ??= crypto.randomUUID().replace(/-/g, '')
    const result = await api<{ event?: { id: string }, inviteErrors?: string[], meeting?: { status: string, invitationsHeld?: boolean } }>(event ? `/api/calendar/events/${event.id}` : '/api/calendar/events', {
      method: event ? 'PATCH' : 'POST',
      body: {
        title: title.value,
        startsAt: savedStart.toISOString(),
        endsAt: savedEnd.toISOString(),
        color: color.value,
        repeat: repeat.value,
        repeatDays: repeatDays.value,
        repeatAnchorDay,
        repeatUntil: repeatUntil === undefined ? undefined : repeatUntil?.toISOString() ?? null,
        repeatInterval: interval,
        repeatWeekday: weekday,
        repeatWeek: week,
        reminderMinutes: reminderMinutes.value,
        allDay: allDay.value,
        effectiveFrom: effectiveFrom?.toISOString(),
        moveOccurrenceToPast: movingToPast,
        attendees: guests.value,
        timeZone: getUserTimeZone(),
        description: description.value,
        location: location.value,
        mailboxId: props.mailbox?.id,
        from: senderAddress(),
        ...(withVideo ? { videoCall: true, requestId: videoRequestId } : {}),
      },
    })
    videoRequestId = null
    if (result?.inviteErrors?.length) toast.add({ title: t('calendar.inviteFailed'), color: 'error' })
    if (result?.meeting?.status === 'failed' && result.event) offerVideoRetry(result.event.id)
    emit('saved')
    open.value = false
    toast.add({ title: event ? t('calendar.eventSaved') : t('calendar.eventCreated'), color: 'success' })
  } catch (error) {
    toast.add({ title: error instanceof ApiError ? error.message : t('calendar.saveFailed'), color: 'error' })
  } finally {
    pending.value = null
  }
}

/** The event was saved but its room was not made: invitations wait, and "Try again" asks for the room once more. */
function offerVideoRetry(eventId: string) {
  const from = senderAddress()
  const mailboxId = props.mailbox?.id
  toast.add({
    title: t('calendar.videoFailed'),
    color: 'warning',
    duration: 0,
    actions: [{
      label: t('calendar.videoRetry'),
      onClick: async () => {
        try {
          await api(`/api/calendar/events/${eventId}/video`, { method: 'POST', body: { from, mailboxId } })
          emit('saved')
        }
        catch {
          toast.add({ title: t('calendar.videoFailed'), color: 'error' })
        }
      },
    }],
  })
}

// Also called from the event popover, with the editor closed.
async function remove(event: CalendarEvent | null = editing.value) {
  if (!event) return
  const recurring = event.repeat !== 'none'
  if (!(await confirmDestructive(recurring ? t('calendar.deleteFuture') : t('calendar.deleteEvent')))) return
  pending.value = 'delete'
  try {
    const result = await api<{ inviteErrors?: string[] }>(`/api/calendar/events/${event.id}`, { method: 'DELETE', body: { effectiveFrom: recurring ? new Date().toISOString() : undefined, from: senderAddress() } })
    if (result?.inviteErrors?.length) toast.add({ title: t('compose.error.sendFailed'), color: 'error' })
    emit('saved')
    open.value = false
    toast.add({ title: t('calendar.eventDeleted'), color: 'success' })
  } catch (error) {
    toast.add({ title: error instanceof ApiError ? error.message : t('calendar.deleteFailed'), color: 'error' })
  } finally {
    pending.value = null
  }
}

function onTimesFocusOut(event: FocusEvent) {
  const container = event.currentTarget as HTMLElement
  if (!container.contains(event.relatedTarget as Node | null)) durationOptionsOpen.value = false
}

// The presets appear when a date or time segment takes focus. Not for the calendar button: the row
// appearing re-centres the dialog between pointerdown and click, so the click would miss the button.
function showDurations(event: FocusEvent) {
  if (!(event.target as HTMLElement | null)?.closest('button')) durationOptionsOpen.value = true
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="editing ? t('calendar.editEvent') : t('calendar.createEvent')"
    :dismissible="pending !== 'save'"
    :ui="{ content: 'max-w-xl max-h-[calc(100dvh-2rem)]', body: 'overflow-y-auto' }"
  >
    <template #body>
      <form class="space-y-3" @submit.prevent="canSave && save()">
        <UInput
          v-model="title"
          :placeholder="t('calendar.addTitle')"
          :aria-label="t('calendar.eventName')"
          variant="ghost"
          size="xl"
          :ui="{ base: 'text-xl font-medium' }"
          autofocus
        />

        <div class="grid grid-cols-[24px_minmax(0,1fr)] items-start gap-3">
          <UIcon name="i-lucide-clock-3" class="mt-2 size-5 text-muted" />
          <div class="min-w-0" @focusout="onTimesFocusOut">
            <div class="grid gap-2">
              <USwitch :model-value="allDay" :label="t('calendar.allDay')" @update:model-value="setAllDay" />
              <UFormField :label="t('calendar.from')">
                <AppDateTimeInput v-model="startsAt" :label="t('calendar.fromLabel')" :date-only="allDay" @focusin="showDurations" />
              </UFormField>
              <UFormField :label="t('calendar.to')">
                <AppDateTimeInput v-model="endsAt" :label="t('calendar.toLabel')" :date-only="allDay" @focusin="showDurations" />
              </UFormField>
            </div>
            <div v-if="durationOptionsOpen && !allDay" class="flex flex-wrap gap-1 pt-1" :aria-label="t('calendar.setDuration')">
              <UButton
                v-for="minutes in durationPresets"
                :key="minutes"
                :label="t(`calendar.dur.${minutes}`)"
                size="xs"
                color="neutral"
                variant="ghost"
                class="rounded-full"
                :disabled="!parsedStart"
                @click="endsAt = eventEndAfterMinutes(startsAt, minutes); durationOptionsOpen = false"
              />
            </div>
          </div>
        </div>

        <div class="grid grid-cols-[24px_minmax(0,1fr)] items-center gap-3">
          <UIcon name="i-lucide-bell" class="size-5 text-muted" />
          <USelect v-model="reminderValue" :items="reminderItems" :aria-label="t('calendar.reminder')" variant="ghost" />
        </div>

        <div class="grid grid-cols-[24px_minmax(0,1fr)] items-start gap-3">
          <UIcon name="i-lucide-repeat-2" class="mt-2 size-5 text-muted" />
          <div class="min-w-0">
            <USelect v-model="repeatSelectValue" :items="repeatItems" :aria-label="t('calendar.repeat')" variant="ghost" />
            <div v-if="repeat === 'weekdays'" role="group" :aria-label="t('calendar.repeatOnWeekdays')" class="flex flex-wrap gap-1.5 px-2 pt-1">
              <UButton
                v-for="day in WEEKDAY_OPTIONS"
                :key="day"
                size="xs"
                class="rounded-full"
                :label="t(`calendar.weekdayShort.${day}` as TranslationKey)"
                :aria-label="t('calendar.repeatOn', { day: t(`weekday.${day}` as TranslationKey) })"
                :aria-pressed="repeatDays.includes(day)"
                :color="repeatDays.includes(day) ? 'primary' : 'neutral'"
                :variant="repeatDays.includes(day) ? 'solid' : 'soft'"
                @click="toggleRepeatDay(day)"
              />
            </div>
          </div>
        </div>

        <div v-if="canInvite" class="grid grid-cols-[24px_minmax(0,1fr)] items-center gap-3">
          <UIcon name="i-lucide-users-round" class="size-5 text-muted" />
          <CalendarGuestInput v-model="guests" :mailbox-id="mailbox?.id" :placeholder="t('calendar.addGuests')" :aria-label="t('calendar.guestsLabel')" />
          <p v-if="guestReplies" class="col-start-2 mt-1 px-2 text-xs text-muted">
            {{ t('calendar.guestResponses', { list: guestReplies }) }}
          </p>
          <p v-if="occurrenceReplies" class="col-start-2 mt-1 px-2 text-xs text-muted">
            {{ t('calendar.occurrenceResponses', { list: occurrenceReplies }) }}
          </p>
        </div>

        <div class="grid grid-cols-[24px_minmax(0,1fr)] items-center gap-3">
          <UIcon name="i-lucide-map-pin" class="size-5 text-muted" />
          <UInput v-model="location" :placeholder="t('calendar.addLocation')" :aria-label="t('calendar.location')" variant="ghost" />
        </div>

        <div v-if="!editing && videoReady" class="grid grid-cols-[24px_minmax(0,1fr)] items-center gap-3">
          <UIcon name="i-lucide-video" class="size-5 text-muted" />
          <UCheckbox v-model="videoCall" :label="t('calendar.addVideoCall')" class="px-2" />
        </div>

        <div class="grid grid-cols-[24px_minmax(0,1fr)] items-start gap-3">
          <UIcon name="i-lucide-align-left" class="mt-2 size-5 text-muted" />
          <UTextarea v-model="description" :placeholder="t('calendar.addDescription')" :aria-label="t('calendar.description')" variant="ghost" autoresize :rows="1" />
        </div>

        <div class="grid grid-cols-[24px_minmax(0,1fr)] items-center gap-3">
          <UIcon name="i-lucide-palette" class="size-5 text-muted" />
          <div role="radiogroup" :aria-label="t('calendar.eventColor')" class="flex flex-wrap items-center gap-1.5 px-2">
            <button
              v-for="option in FOLDER_COLOR_OPTIONS"
              :key="option.value"
              type="button"
              role="radio"
              :aria-label="t(folderColorKeys[option.value])"
              :title="t(folderColorKeys[option.value])"
              :aria-checked="color === option.value"
              class="size-7 rounded-full border-2 transition-transform hover:scale-110"
              :class="color === option.value ? 'border-inverted ring-2 ring-accented ring-offset-2 ring-offset-default' : 'border-transparent'"
              :style="{ backgroundColor: option.value }"
              @click="color = option.value"
            />
          </div>
        </div>

        <button type="submit" class="hidden" />
      </form>
    </template>
    <template #footer>
      <div class="flex w-full justify-between gap-2">
        <div>
          <UButton
            v-if="editing"
            icon="i-lucide-trash-2"
            :label="t('common.delete')"
            color="error"
            variant="ghost"
            :loading="pending === 'delete'"
            :disabled="pending !== null"
            @click="remove()"
          />
        </div>
        <UButton
          class="rounded-full px-6"
          :label="pending === 'save' ? t('common.saving') : t('settings.autoReply.save')"
          :loading="pending === 'save'"
          :disabled="!canSave"
          @click="save()"
        />
      </div>
    </template>
  </UModal>

  <UModal v-model:open="customOpen" :title="t('calendar.customRepeat.title')" :ui="{ content: 'max-w-sm' }">
    <template #body>
      <div class="space-y-4 text-sm">
        <div class="flex items-center gap-2">
          <span>{{ t('calendar.repeatInterval') }}</span>
          <UInputNumber v-model="customDraft.interval" :min="1" :max="999" class="w-24" :aria-label="t('calendar.repeatInterval')" />
          <USelect v-model="customDraft.unit" :items="customUnitItems" class="w-32" :aria-label="t('calendar.customRepeat.unit')" />
        </div>
        <div v-if="customDraft.unit === 'monthly'" class="flex flex-wrap items-center gap-2">
          <USelect v-model="customDraft.mode" :items="monthlyModeItems" class="w-auto" :aria-label="t('calendar.repeat')" />
          <template v-if="customDraft.mode === 'weekday'">
            <USelect v-model="customDraft.week" :items="repeatWeekItems" class="w-28" :aria-label="t('calendar.repeatWeek')" />
            <USelect v-model="customDraft.weekday" :items="repeatWeekdayItems" class="w-36" :aria-label="t('calendar.repeatWeekday')" />
          </template>
        </div>
        <URadioGroup v-model="customDraft.ends" :legend="t('calendar.customRepeat.ends')" :items="endsModeItems" :ui="{ item: 'items-center', legend: 'mb-2' }">
          <template #label="{ item }">
            <span class="flex items-center gap-3">
              <span class="w-12">{{ item.label }}</span>
              <AppDateTimeInput v-if="item.value === 'on'" v-model="customEndsOnValue" date-only :disabled="customDraft.ends !== 'on'" :label="t('calendar.customRepeat.on')" />
              <template v-else-if="item.value === 'after'">
                <UInputNumber v-model="customDraft.endsAfter" :min="1" :max="999" class="w-24" :disabled="customDraft.ends !== 'after'" :aria-label="t('calendar.customRepeat.after')" />
                <span>{{ t('calendar.customRepeat.occurrences') }}</span>
              </template>
            </span>
          </template>
        </URadioGroup>
      </div>
    </template>
    <template #footer>
      <UButton :label="t('common.cancel')" color="neutral" variant="ghost" @click="customOpen = false" />
      <UButton :label="t('common.done')" @click="applyCustomRepeat" />
    </template>
  </UModal>
</template>

// Ported from upstream's src/components/settings/takeout-{calendar,contacts,drive}-card-types.d.ts.
import type { CalendarSource, ContactSource, DriveScan } from '#lib/import/takeout-data-types'
import type { CalendarRunSummary } from '#lib/import/takeout-calendar-types'

import type { ContactRunSummary } from '#lib/import/takeout-contacts-types'

export type CalendarRowState = {
  included: boolean
  color: string
  googleAddress: string
}

export type CalendarRunProgress = {
  mode: 'import' | 'preview'
  label: string
  index: number
  count: number
  done: number
  total: number
}

export type CalendarRunResult = {
  id: string
  label: string
  mode: 'import' | 'preview'
  summary: CalendarRunSummary
}

export type TakeoutCalendarCardProps = {
  sources: CalendarSource[]
}

export type ContactRunProgress = {
  mode: 'import' | 'preview'
  label: string
  index: number
  count: number
  done: number
  total: number
}

export type ContactRunResult = {
  id: string
  label: string
  mode: 'import' | 'preview'
  /** Photos are only imported from vCard files, and only when asked for. */
  photos: boolean
  summary: ContactRunSummary
}

export type TakeoutContactsCardProps = {
  sources: ContactSource[]
}

export type TakeoutDriveCardProps = {
  drive: DriveScan
}

export type DriveStorage = { used?: number; limit: number | null }


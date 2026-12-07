// (fork) #db/pending-columns: calendar and contacts keep working before migrations 0116 to 0118.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { eq } from 'drizzle-orm'
import { afterEach, expect, test } from 'vitest'
import { calendarEvents, contacts } from '../../server/db/schema'
import { setMissingColumnsForTest } from '../../server/db/pending-columns'
import { d1Drizzle, root } from './helpers/fixtures.mjs'

const MIGRATIONS = join(root, 'server/db/migrations/sqlite')
const PENDING_MIGRATIONS = ['0116_calendar_event_rrule', '0117_dav_change_names', '0118_contacts_dav_card', '20261207070656_calendar_all_day_column']

/** The production schema, with or without the migrations this port adds. */
function database(pending: boolean) {
  const sqlite = new DatabaseSync(':memory:', { enableDoubleQuotedStringLiterals: true })
  for (const name of readdirSync(MIGRATIONS).sort()) {
    if (pending && PENDING_MIGRATIONS.includes(name)) continue
    if (!existsSync(join(MIGRATIONS, name, 'migration.sql'))) continue
    for (const statement of readFileSync(join(MIGRATIONS, name, 'migration.sql'), 'utf8').split(/-->\s*statement-breakpoint/)) {
      const clean = statement.replace(/^\s*--.*$/gm, '').trim()
      if (clean) sqlite.exec(clean)
    }
  }
  // The rows under test belong to a user; foreign keys to them are not what this checks.
  sqlite.exec('PRAGMA foreign_keys = OFF')
  return d1Drizzle(sqlite)
}

const PENDING = [calendarEvents.rrule, calendarEvents.recurrenceId, calendarEvents.davObjectId, calendarEvents.allDay, contacts.davCardId]

afterEach(() => setMissingColumnsForTest([]))

test('events are created, read and updated before 0116 is applied', async () => {
  setMissingColumnsForTest(PENDING)
  const db = database(true)
  const now = new Date('2026-12-07T10:00:00Z')
  await db.insert(calendarEvents).values({ id: 'e1', userId: 'u1', title: 'Stand-up', startsAt: now, endsAt: now, allDay: true, rrule: null, createdAt: now, updatedAt: now })
  const [row] = await db.select().from(calendarEvents).where(eq(calendarEvents.id, 'e1'))
  expect(row).toMatchObject({ id: 'e1', title: 'Stand-up', rrule: null, recurrenceId: null, davObjectId: null, allDay: false })
  await db.update(calendarEvents).set({ title: 'Retro', allDay: true, rrule: 'FREQ=DAILY' }).where(eq(calendarEvents.id, 'e1'))
  await db.update(calendarEvents).set({ allDay: false }).where(eq(calendarEvents.id, 'e1'))
  const [updated] = await db.select({ title: calendarEvents.title, allDay: calendarEvents.allDay }).from(calendarEvents)
  expect(updated).toEqual({ title: 'Retro', allDay: false })
})

test('contacts are saved before 0118 is applied', async () => {
  setMissingColumnsForTest(PENDING)
  const db = database(true)
  const [saved] = await db.insert(contacts).values({ id: 'c1', userId: 'u1', email: 'a@example.com', createdAt: new Date() }).returning()
  expect(saved).toMatchObject({ id: 'c1', email: 'a@example.com', davCardId: null })
})

test('nothing is dropped once the columns exist', async () => {
  const db = database(false)
  const now = new Date('2026-12-07T10:00:00Z')
  await db.insert(calendarEvents).values({ id: 'e1', userId: 'u1', title: 'Holiday', startsAt: now, endsAt: now, allDay: true, repeat: 'custom', rrule: 'FREQ=WEEKLY', createdAt: now, updatedAt: now })
  const [row] = await db.select().from(calendarEvents)
  expect(row).toMatchObject({ allDay: true, rrule: 'FREQ=WEEKLY' })
})

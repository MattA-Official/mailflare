// (fork) Columns that a migration production may not have applied yet. Matt applies migrations by hand
// from the admin update card, so new code runs against the old schema for a while. Drizzle names every
// column in an insert and selects every column of a table, so without this a new column breaks every
// write to its table (an error) and every read (D1 reads an unknown double-quoted column as a string
// literal holding its name).
//
// - Reads: a value equal to the column's own name (or an invalid Date made from it) maps to the column's default, or null.
// - Writes: once `ensurePendingColumns` has seen a column missing, inserts leave it out and updates
//   drop it from their SET.
// A filter on a missing column still compares the literal; the DAV code that does so finds nothing
// until the migration is applied.
import { is, SQL, sql, type Column } from "drizzle-orm";
import { SQLiteDialect } from "drizzle-orm/sqlite-core";
import { calendarEvents, contacts, davChanges, davCollections } from "#db/schema";

const PENDING: Column[] = [
	// 0116_calendar_event_rrule
	calendarEvents.rrule,
	calendarEvents.recurrenceId,
	calendarEvents.davObjectId,
	calendarEvents.allDay,
	// 0117_dav_change_names
	davChanges.resourceName,
	// 0118_contacts_dav_card
	contacts.davCardId,
	davCollections.seedStartedAt,
	davCollections.seedCursor,
];

const missing = new Set<Column>();
let checkedAt = 0;
let allPresent = false;
const RECHECK_MS = 60_000;

type PatchableColumn = Column & { mapFromDriverValue(value: unknown): unknown; shouldDisableInsert(): boolean };

for (const column of PENDING as PatchableColumn[]) {
	const fromDriver = column.mapFromDriverValue.bind(column);
	const fallback = column.hasDefault && !is(column.default, SQL) ? column.default : null;
	// A timestamp's codec has already turned the name into an invalid Date by the time this runs.
	column.mapFromDriverValue = (value: unknown) => (value === column.name || (value instanceof Date && Number.isNaN(value.getTime())) ? fallback : fromDriver(value));
	const disableInsert = column.shouldDisableInsert.bind(column);
	column.shouldDisableInsert = () => missing.has(column) || disableInsert();
}

type UpdateSet = Record<string, unknown>;
const dialect = SQLiteDialect.prototype as unknown as { buildUpdateSet(table: unknown, set: UpdateSet): SQL };
const buildUpdateSet = dialect.buildUpdateSet;
dialect.buildUpdateSet = function (this: unknown, table: unknown, set: UpdateSet) {
	if (!missing.size) return buildUpdateSet.call(this, table, set);
	const columns = (table as Record<symbol, Record<string, Column>>)[Symbol.for("drizzle:Columns")];
	if (!columns) return buildUpdateSet.call(this, table, set);
	const kept: UpdateSet = {};
	for (const [key, value] of Object.entries(set)) if (!columns[key] || !missing.has(columns[key])) kept[key] = value;
	if (Object.keys(kept).length || !Object.keys(set).length) return buildUpdateSet.call(this, table, kept);
	// Every column set was missing: a SET that changes nothing keeps the statement valid.
	const first = Object.values(columns)[0]!;
	return sql`${sql.identifier(first.name)} = ${sql.identifier(first.name)}`;
};

/** Looks for the pending columns once per isolate, and again every minute while any is missing. */
export async function ensurePendingColumns(d1: D1Database | undefined): Promise<void> {
	if (!d1 || allPresent || Date.now() - checkedAt < RECHECK_MS) return;
	checkedAt = Date.now();
	try {
		const tables = [...new Set(PENDING.map((column) => tableName(column)))];
		const { results } = await d1
			.prepare(`SELECT m.name AS tbl, p.name AS col FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type = 'table' AND m.name IN (${tables.map(() => "?").join(", ")})`)
			.bind(...tables)
			.all<{ tbl: string; col: string }>();
		const present = new Set(results.map((row) => `${row.tbl}.${row.col}`));
		missing.clear();
		for (const column of PENDING) if (!present.has(`${tableName(column)}.${column.name}`)) missing.add(column);
		allPresent = missing.size === 0;
	} catch (error) {
		console.warn("Could not check for pending columns", error);
	}
}

/** After migrations run: look again on the next request. */
export function resetPendingColumns(): void {
	checkedAt = 0;
	allPresent = false;
}

/** For tests. */
export function setMissingColumnsForTest(columns: Column[]): void {
	missing.clear();
	for (const column of columns) missing.add(column);
	allPresent = missing.size === 0;
	checkedAt = Date.now();
}

function tableName(column: Column): string {
	return ((column as unknown as { table: Record<symbol, string> }).table)[Symbol.for("drizzle:Name")]!;
}

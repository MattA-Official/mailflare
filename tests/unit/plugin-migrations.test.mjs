// Ported from upstream's tests/plugin-migrations.test.mjs (0.6.0), SQLite only. The fork's apps own the same
// kind of tables, but Booking's `bookings` is still a core migration here, so no app has a numbered file yet.
import assert from "node:assert/strict";
import { afterAll as after, test } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { readCatalog, readMigrationFiles } from "../../scripts/resolve-plugins.mjs";
import { loadFixture, root } from "./helpers/fixtures.mjs";

const core = { pending: [] };
globalThis.pluginMigrationsTest = core;
const mocks = {
	"#plugins/generated": "export const plugins = [];",
	"#lib/migrations/service": "export async function getCoreMigrationStatus(){return {pending: globalThis.pluginMigrationsTest.pending, unknown: []}}",
};
const migrationsFixture = await loadFixture({ name: "plugin-migrations", entryPoint: "server/lib/plugins/migrations.ts", mocks });
const dataFixture = await loadFixture({ name: "plugin-data-utils", entryPoint: "server/lib/plugins/data-utils.ts", mocks: {} });
const lib = { ...(await migrationsFixture.import()), ...(await dataFixture.import()) };
after(() => {
	migrationsFixture.dispose();
	dataFixture.dispose();
	delete globalThis.pluginMigrationsTest;
});

const apps = readCatalog().filter((plugin) => plugin.tables?.length);
const bundle = apps.map((app) => ({ id: app.id, tables: app.tables, migrations: readMigrationFiles(app) }));

/** Like D1: `batch` is one transaction. */
function d1(sqlite) {
	const prepare = (sql) => {
		const statement = {
			values: [],
			bind(...values) { statement.values = values; return statement; },
			async all() { return { results: sqlite.prepare(sql).all(...statement.values), success: true, meta: {} }; },
			async run() { const result = sqlite.prepare(sql).run(...statement.values); return { results: [], success: true, meta: { changes: Number(result.changes) } }; },
			async first() { return sqlite.prepare(sql).get(...statement.values) ?? null; },
		};
		return statement;
	};
	return {
		prepare,
		async batch(statements) {
			sqlite.exec("BEGIN");
			try {
				const results = [];
				for (const statement of statements) results.push(await statement.run());
				sqlite.exec("COMMIT");
				return results;
			} catch (error) {
				sqlite.exec("ROLLBACK");
				throw error;
			}
		},
	};
}

const coreDir = join(root, "server/db/migrations/sqlite");
const coreStatements = readdirSync(coreDir).sort().flatMap((name) => readFileSync(join(coreDir, name, "migration.sql"), "utf8").split("--> statement-breakpoint").map((part) => part.trim()).filter(Boolean));
function database() {
	const sqlite = new DatabaseSync(":memory:");
	for (const statement of coreStatements) sqlite.exec(statement);
	sqlite.exec("PRAGMA foreign_keys = ON");
	return { sqlite, db: d1(sqlite) };
}

/** Everything a set of tables consists of, to compare before and after. */
function shape(sqlite, tables) {
	return sqlite.prepare(`SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND tbl_name IN (${tables.map(() => "?").join(",")}) AND name NOT LIKE 'sqlite_%' ORDER BY type, name`).all(...tables).map((row) => `${row.type} ${row.name}: ${row.sql}`);
}
const owned = (id) => apps.find((app) => app.id === id).tables;
const ledger = (sqlite) => sqlite.prepare("SELECT plugin_id, name FROM plugin_migrations ORDER BY plugin_id, name").all();
const opts = (extra = {}) => ({ bundle, includeDisabled: true, ...extra });

test("a baseline is only recorded where the tables already exist", async () => {
	const { sqlite, db } = database();
	const before = shape(sqlite, owned("app-calendar"));
	assert.ok((await lib.getPendingPluginMigrations(db, opts())).includes("plugin:app-calendar/0000_baseline"));
	const applied = await lib.applyPluginMigrations(db, opts());
	assert.deepEqual(applied.sort(), apps.map((app) => `plugin:${app.id}/0000_baseline`).sort());
	assert.deepEqual([...new Set(ledger(sqlite).map((row) => row.plugin_id))].sort(), apps.map((app) => app.id).sort());
	assert.deepEqual(shape(sqlite, owned("app-calendar")), before);
	assert.deepEqual(await lib.applyPluginMigrations(db, opts()), []);
});

test("(fork) plugin steps wait while core migrations are pending", async () => {
	const { sqlite, db } = database();
	core.pending = ["20991231000000_later"];
	try {
		assert.deepEqual(await lib.applyPluginMigrations(db, opts()), []);
		assert.equal(sqlite.prepare("SELECT name FROM sqlite_master WHERE name = 'plugin_migrations'").get(), undefined);
		// Still listed, so the update card shows them.
		assert.ok((await lib.getPendingPluginMigrations(db, opts())).length > 0);
	} finally {
		core.pending = [];
	}
});

test("an app that is switched off waits for its migrations", async () => {
	const { sqlite, db } = database();
	sqlite.prepare("INSERT INTO plugin_states (plugin_id, enabled, updated_at) VALUES ('app-drive', 0, 1)").run();
	const applied = await lib.applyPluginMigrations(db, { bundle });
	assert.ok(applied.includes("plugin:app-calendar/0000_baseline"));
	assert.ok(!applied.some((name) => name.includes("app-drive")));
	assert.deepEqual(await lib.getPendingPluginMigrations(db, { bundle, only: "app-drive" }), []);
	assert.deepEqual(await lib.applyPluginMigrations(db, { bundle, only: "app-drive", includeDisabled: true }), ["plugin:app-drive/0000_baseline"]);
});

test("cleanup refuses while the app is on or something that needs it is on", () => {
	const entry = (id, extra = {}) => ({ id, name: id, requires: [], ...extra });
	const calendar = entry("calendar");
	const available = [calendar, entry("booking", { requires: ["calendar"] })];
	assert.match(lib.cleanupRefusal(calendar, available, { built: () => true, on: (id) => id === "calendar" }), /Turn calendar off first/);
	assert.match(lib.cleanupRefusal(calendar, available, { built: () => true, on: (id) => id === "booking" }), /booking needs calendar/);
	assert.equal(lib.cleanupRefusal(calendar, available, { built: () => true, on: () => false }), null);
	// An app that is not in the build cannot run, so it counts as off.
	assert.equal(lib.cleanupRefusal(calendar, available, { built: () => false, on: () => true }), null);
	assert.equal(lib.cleanupRefusal(entry("x", { cleanupBlocked: "Not now" }), available, { built: () => true, on: () => false }), "Not now");
});

test("emptying keeps the tables, clears every row in chunks and lets foreign keys from other tables go with them", async () => {
	const { sqlite, db } = database();
	sqlite.exec("CREATE TABLE parent (id text PRIMARY KEY); CREATE TABLE child (id text PRIMARY KEY, parent_id text REFERENCES parent(id) ON DELETE cascade); CREATE TABLE outside (id text PRIMARY KEY, parent_id text REFERENCES parent(id) ON DELETE set null);");
	for (let index = 0; index < 1200; index += 1) sqlite.prepare("INSERT INTO parent (id) VALUES (?)").run(`p${index}`);
	sqlite.prepare("INSERT INTO child (id, parent_id) VALUES ('c1', 'p1')").run();
	sqlite.prepare("INSERT INTO outside (id, parent_id) VALUES ('o1', 'p2')").run();
	const result = await lib.emptyOwnedTables(db, ["parent", "child"]);
	assert.equal(result.failed.size, 0);
	assert.deepEqual(result.remaining, []);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS c FROM parent").get().c, 0);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS c FROM child").get().c, 0);
	assert.deepEqual({ ...sqlite.prepare("SELECT id, parent_id FROM outside").get() }, { id: "o1", parent_id: null });
	// A small budget stops early and says what is left; running again finishes.
	for (let index = 0; index < 1200; index += 1) sqlite.prepare("INSERT INTO parent (id) VALUES (?)").run(`q${index}`);
	const partial = await lib.emptyOwnedTables(db, ["parent"], 2);
	assert.deepEqual(partial.remaining, ["parent"]);
	assert.ok(sqlite.prepare("SELECT COUNT(*) AS c FROM parent").get().c > 0);
	assert.deepEqual((await lib.emptyOwnedTables(db, ["parent"])).remaining, []);
});

test("cleanup drops the tables and the ledger rows, and switching on again runs the baseline", async () => {
	const { sqlite, db } = database();
	await lib.applyPluginMigrations(db, opts());
	const tables = owned("app-calendar");
	const before = shape(sqlite, tables);
	const { dropped, failed } = await lib.dropOwnedTables(db, tables);
	assert.equal(failed.size, 0);
	assert.deepEqual(dropped.sort(), [...tables].sort());
	await lib.forgetPluginMigrations(db, "app-calendar");
	assert.deepEqual(shape(sqlite, tables), []);
	assert.ok(!ledger(sqlite).some((row) => row.plugin_id === "app-calendar"));
	// Core and the other apps are untouched.
	assert.ok(sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name = 'dav_changes'").get());
	assert.ok(ledger(sqlite).some((row) => row.plugin_id === "app-drive"));
	assert.deepEqual(await lib.applyPluginMigrations(db, opts({ only: "app-calendar" })), ["plugin:app-calendar/0000_baseline"]);
	assert.deepEqual(shape(sqlite, tables), before);
});

test("a later numbered migration applies after the baseline, on both paths", async () => {
	const extra = (list) => list.map((plugin) => plugin.id === "app-booking" ? { ...plugin, migrations: { sqlite: [...plugin.migrations.sqlite, { name: "0001_note", statements: ["ALTER TABLE booking_events ADD COLUMN note_for_test text"] }] } } : plugin);
	const { sqlite, db } = database();
	await lib.applyPluginMigrations(db, opts());
	assert.deepEqual(await lib.applyPluginMigrations(db, opts({ bundle: extra(bundle) })), ["plugin:app-booking/0001_note"]);
	assert.ok(sqlite.prepare("PRAGMA table_info(booking_events)").all().some((column) => column.name === "note_for_test"));
	// After "Remove data": the baseline creates the tables, then the file runs.
	await lib.dropOwnedTables(db, owned("app-booking"));
	await lib.forgetPluginMigrations(db, "app-booking");
	assert.deepEqual(await lib.applyPluginMigrations(db, opts({ bundle: extra(bundle) })), ["plugin:app-booking/0000_baseline", "plugin:app-booking/0001_note"]);
	assert.ok(sqlite.prepare("PRAGMA table_info(booking_events)").all().some((column) => column.name === "note_for_test"));
});

test("a half-removed app is repaired instead of skipped", async () => {
	const { sqlite, db } = database();
	await lib.applyPluginMigrations(db, opts());
	const before = shape(sqlite, owned("app-drive"));
	sqlite.exec("DROP TABLE drive_shares");
	await lib.forgetPluginMigrations(db, "app-drive");
	assert.deepEqual(await lib.applyPluginMigrations(db, opts({ only: "app-drive" })), ["plugin:app-drive/0000_baseline"]);
	assert.deepEqual(shape(sqlite, owned("app-drive")), before);
});

test("every owned table has one owner and comes from the core schema or its plugin's migrations", async () => {
	const { schemaTableNames, validateOwnedTables } = await import("../../scripts/resolve-plugins-utils.mjs");
	const catalog = apps.map(({ id, kind, tables }) => ({ id, kind, tables }));
	const schema = schemaTableNames(readFileSync(join(root, "server/db/schema/index.ts"), "utf8"));
	const files = new Map(bundle.map(({ id, migrations }) => [id, migrations]));
	const owners = validateOwnedTables(catalog, schema, files);
	assert.equal(owners.size, apps.reduce((total, app) => total + app.tables.length, 0));
	assert.throws(() => validateOwnedTables([...catalog, { id: "other", kind: "app", tables: ["messages"] }], schema, files), /both own the table "messages"/);
	assert.throws(() => validateOwnedTables([{ id: "x", kind: "app", tables: ["nope"] }], schema), /no migration in migrations\/sqlite creates it/);
	assert.throws(() => validateOwnedTables([{ id: "x", kind: "feature", tables: ["users"] }], schema), /cannot claim core table "users"/);
	for (const table of ["users", "domains", "contacts", "dav_collections", "dav_changes", "dav_sync_state", "plugin_migrations"]) assert.equal(owners.has(table), false, table);
});

test("an extension can migrate its own tables from a numbered file without a core table or baseline", async () => {
	const { validateOwnedTables } = await import("../../scripts/resolve-plugins-utils.mjs");
	const id = "sample-extension";
	const tables = ["extension_notes"];
	const catalog = [{ id, kind: "feature", tables }];
	const migrations = { sqlite: [{ name: "0001_notes", statements: ["-- Plugin-owned\nCREATE TABLE IF NOT EXISTS extension_notes (id VARCHAR(64) PRIMARY KEY)"] }] };
	const files = new Map([[id, migrations]]);
	assert.equal(validateOwnedTables(catalog, [], files).get(tables[0]), id);
	assert.throws(() => validateOwnedTables(catalog, [], new Map([[id, { sqlite: [] }]])), /no migration in migrations\/sqlite creates it/);
	assert.throws(() => validateOwnedTables([{ ...catalog[0], tables: [] }], [], files), /creates "extension_notes".*does not own it/);
	const { sqlite, db } = database();
	try {
		const options = { bundle: [{ id, tables, migrations }] };
		sqlite.prepare("INSERT INTO plugin_states (plugin_id, enabled, updated_at) VALUES (?, 0, 1)").run(id);
		assert.deepEqual(await lib.applyPluginMigrations(db, options), []);
		assert.deepEqual(shape(sqlite, tables), []);
		sqlite.prepare("UPDATE plugin_states SET enabled = 1 WHERE plugin_id = ?").run(id);
		assert.deepEqual(await lib.applyPluginMigrations(db, options), [`plugin:${id}/0001_notes`]);
		assert.ok(shape(sqlite, tables)[0].includes("extension_notes"));
		assert.deepEqual(await lib.applyPluginMigrations(db, options), []);
	} finally {
		sqlite.close();
	}
});

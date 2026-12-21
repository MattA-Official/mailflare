import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createdTableName } from "../server/lib/plugins/migration-sql.mjs";

/** Plugin folder per dialect, under `packages/<plugin>/migrations/`. Upstream also reads `pg` and `mysql`; the fork is D1 only. */
export const MIGRATION_FOLDERS = { sqlite: "sqlite" };
const BREAKPOINT = "--> statement-breakpoint";

/** Numbered migrations shipped in a plugin package. A baseline is the file whose name ends in `_baseline`. */
export function readMigrationFiles(plugin) {
	return Object.fromEntries(Object.entries(MIGRATION_FOLDERS).map(([dialect, folder]) => {
		const directory = join(plugin.directory, "migrations", folder);
		const files = existsSync(directory) ? readdirSync(directory).filter((name) => name.endsWith(".sql")).sort() : [];
		return [dialect, files.map((file) => ({
			name: file.replace(/\.sql$/, ""),
			...(/_baseline\.sql$/.test(file) ? { baseline: true } : {}),
			statements: readFileSync(join(directory, file), "utf8").split(BREAKPOINT).map((part) => part.trim()).filter(Boolean),
		}))];
	}));
}

/** Permanent tables explicitly created by these migrations. Identifiers are local to Mailflare's database schema. */
export function createdMigrationTables(migrations) {
	const tables = new Set();
	for (const { statements } of migrations) {
		for (const statement of statements) {
			const table = createdTableName(statement);
			if (table) tables.add(table);
		}
	}
	return tables;
}

/** A plugin that owns tables from the core history ships a baseline first; one that owns none ships no migrations. */
export function checkMigrationFiles(plugin, files, coreTables) {
	if (!plugin.tables?.length) {
		if (Object.values(files).some((list) => list.length)) throw new Error(`Plugin ${plugin.id} has migration files but lists no tables`);
		return;
	}
	const numbered = createdMigrationTables(files.sqlite.filter((file) => !file.baseline));
	const inheritsBaseline = plugin.tables.some((table) => coreTables.has(table) && !numbered.has(table));
	if (inheritsBaseline && files.sqlite[0]?.name !== "0000_baseline") throw new Error(`Plugin ${plugin.id} has tables from the core history but no 0000_baseline.sql`);
}

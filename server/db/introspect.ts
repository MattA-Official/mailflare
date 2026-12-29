/** Schema introspection for raw `env.DB` callers (backups, setup checks). D1 is SQLite. */

/** Names of the tables in the database. */
export async function listTableNames(db: D1Database): Promise<Set<string>> {
	const result = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>();
	return new Set(result.results.map((row) => row.name));
}

/** Column names of a table, or an empty set when it does not exist. */
export async function listColumnNames(db: D1Database, table: string): Promise<Set<string>> {
	const result = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
	return new Set(result.results.map((column) => column.name));
}

export function quoteIdentifier(name: string): string {
	return `"${name.replaceAll('"', '""')}"`;
}

/**
 * `listTableNames` plus, in the same single query, which of them are virtual tables or their shadow
 * tables (search indexes: derived data) and which have no rowid.
 */
export async function describeTables(db: D1Database): Promise<{ names: Set<string>; virtual: Set<string>; withoutRowid: Set<string> }> {
	const rows = (await db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'").all<{ name: string; sql?: string | null }>()).results;
	const roots = rows.filter((row) => /^\s*CREATE\s+VIRTUAL/i.test(row.sql ?? "")).map((row) => row.name);
	return {
		names: new Set(rows.map((row) => row.name)),
		virtual: new Set(rows.map((row) => row.name).filter((name) => roots.some((root) => name === root || name.startsWith(`${root}_`)))),
		withoutRowid: new Set(rows.filter((row) => /WITHOUT\s+ROWID/i.test(row.sql ?? "")).map((row) => row.name)),
	};
}

/** `tables` reordered so that each table comes after the ones its foreign keys point at. */
export async function orderByReferences(db: D1Database, tables: string[]): Promise<string[]> {
	if (tables.length < 2) return tables;
	const links: { child: string; parent: string }[] = [];
	// One table at a time: D1 refuses a pragma over every table because of its own internal ones.
	for (const child of tables) for (const row of (await db.prepare(`PRAGMA foreign_key_list(${quoteIdentifier(child)})`).all<{ table: string }>()).results) links.push({ child, parent: row.table });
	const wanted = new Set(tables);
	const ordered: string[] = [];
	const seen = new Set<string>();
	const visit = (table: string) => {
		if (seen.has(table)) return;
		seen.add(table);
		for (const link of links) if (link.child === table && wanted.has(link.parent)) visit(link.parent);
		ordered.push(table);
	};
	tables.forEach(visit);
	return ordered;
}

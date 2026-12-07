import { drizzle } from "drizzle-orm/d1";
import { schema } from "#db/schema";
// (fork) Patches Drizzle for columns whose migration may not be applied yet.
import "#db/pending-columns";

export type AppDatabase = ReturnType<typeof createDb>;

export function createDb(d1: D1Database) {
	return drizzle(d1);
}

/** The drizzle instance for the D1 binding. */
export function getDb(env: Pick<CloudflareEnv, "DB">) {
	if (!env.DB) {
		throw new Error("No database binding configured");
	}
	return createDb(env.DB);
}

export { schema };

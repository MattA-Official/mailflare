import { eq, sql } from "drizzle-orm";
import { getDb } from "#db";
import { appSettings } from "#db/schema";
import { isMissingColumnError } from "#lib/database-errors";

const CACHE_MS = 30_000;

export type DavSwitches = { calendar: boolean; contacts: boolean };

const OFF: DavSwitches = { calendar: false, contacts: false };
let cached: { value: DavSwitches; at: number } | null = null;

/** Forget the cached switches, so an administrator's change shows at once in this isolate (others catch up within 30 s). */
export function clearDavEnabledCache() {
	cached = null;
}

/**
 * Which of CalDAV (calendar) and CardDAV (contacts) the administrator turned on. Both off when the row or the
 * `dav_enabled` column is missing (migration 0097 not applied yet) and on any read error, because the safe answer
 * for a protocol that accepts credentials is "off". Before migration 0115 there is one switch, so contacts follow it.
 * Cached for 30 s per isolate: this runs before authentication on every request.
 */
export async function getDavSwitches(env: CloudflareEnv): Promise<DavSwitches> {
	const now = Date.now();
	if (cached && now - cached.at < CACHE_MS) return cached.value;
	let value = OFF;
	try {
		const db = getDb(env);
		try {
			// Fork: read the contacts switch raw. Before migration 0115 D1 returns the column's own name as a string
			// instead of failing, and then contacts follow the calendar switch as they did before.
			const [row] = await db.select({ calendar: appSettings.davEnabled, contacts: sql<unknown>`"dav_contacts_enabled"` }).from(appSettings).where(eq(appSettings.id, "default")).limit(1);
			if (row) value = { calendar: !!row.calendar, contacts: typeof row.contacts === "string" ? !!row.calendar : Number(row.contacts) === 1 };
		} catch (error) {
			if (!isMissingColumnError(error)) throw error;
			const [row] = await db.select({ enabled: appSettings.davEnabled }).from(appSettings).where(eq(appSettings.id, "default")).limit(1);
			if (row) value = { calendar: !!row.enabled, contacts: !!row.enabled };
		}
	} catch (error) {
		if (!isMissingColumnError(error)) console.warn("Could not read the CalDAV/CardDAV switches; treating them as off", error);
	}
	cached = { value, at: now };
	return value;
}

/** Whether any of calendar or contacts sync is on. */
export async function isDavEnabled(env: CloudflareEnv): Promise<boolean> {
	const { calendar, contacts } = await getDavSwitches(env);
	return calendar || contacts;
}

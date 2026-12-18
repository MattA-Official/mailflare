import assert from "node:assert/strict";
import { test } from "vitest";
import { loadApp } from "./helpers/real-db.mjs";

const { app, newDatabase } = await loadApp("raw-sweeper-markers", `export { sweepOrphanedRawMail } from "./packages/plugin-app-email/src/system/lib/email/raw-sweeper.ts";`);

function bucket(objects) {
	const store = new Map(objects);
	return {
		store,
		async list({ prefix, cursor, limit = 100 }) {
			const keys = [...store.keys()].filter((key) => key.startsWith(prefix) && (!cursor || key > cursor)).sort();
			const page = keys.slice(0, limit);
			return { objects: page.map((key) => ({ key, uploaded: store.get(key) })), truncated: keys.length > page.length, cursor: page.at(-1) };
		},
		async delete(keys) { for (const key of [].concat(keys)) store.delete(key); },
	};
}

// Fork: upstream's test here covers its Resend replay markers, which the fork does not have. This one covers the
// same commit's other change: unreferenced raw mail stays 29 days, past both queues' retention, before it is swept.
test("the daily sweep keeps unreferenced raw mail for 29 days so a dead-lettered job can be requeued", async (t) => {
	const { env } = await newDatabase(t);
	const now = new Date("2026-11-25T12:00:00Z");
	const day = 24 * 60 * 60 * 1000;
	const files = bucket([
		["inbound/old", new Date(now.getTime() - 30 * day)],
		["inbound/recoverable", new Date(now.getTime() - 10 * day)],
		["inbound/new", new Date(now.getTime() - 60_000)],
	]);
	await app.sweepOrphanedRawMail({ ...env, BUCKET: files }, now);
	assert.deepEqual([...files.store.keys()].sort(), ["inbound/new", "inbound/recoverable"]);
});

import assert from "node:assert/strict";
import { test } from "vitest";
import { loadApp } from "./helpers/real-db.mjs";

// With the Email app switched off, mail already queued is dropped once (its raw object removed), never stored or retried.

const { app, newDatabase } = await loadApp("email-app-off", `export { processInboundMessage } from "./packages/plugin-app-email/src/system/lib/incoming/process.ts";`, { mocks: {
	"#lib/apps/mail-app": `export const EMAIL_APP_OFF_REASON = "off"; export const isEmailAppOn = async () => globalThis.__emailOn;`,
} });

const seed = `
	INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES ('owner', 'owner@example.com', 'hash', 'Owner', 'user', 1);
	INSERT INTO domains (id, user_id, hostname, zone_id, status, created_at) VALUES ('domain-1', 'owner', 'example.com', 'zone-1', 'active', 1);
	INSERT INTO mailboxes (id, user_id, domain_id, local_part, created_at) VALUES ('mb-owner', 'owner', 'domain-1', 'owner', 1);
`;

test("queued mail is dropped and its raw object removed while Email is off", async (t) => {
	const { env, sqlite } = await newDatabase(t, seed);
	const deleted = [];
	env.BUCKET = { delete: async (key) => { deleted.push(key); }, get: async () => { throw new Error("must not read the mail"); } };
	globalThis.__emailOn = false;
	await app.processInboundMessage(env, { rawR2Key: "inbound/one.eml", from: "sam@example.net", to: "owner@example.com", headers: {} });
	assert.deepEqual(deleted, ["inbound/one.eml"]);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM messages").get().n, 0);
});

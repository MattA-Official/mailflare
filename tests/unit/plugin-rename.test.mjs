import assert from "node:assert/strict";
import { test } from "vitest";
import { loadApp } from "./helpers/real-db.mjs";

// Fork-only test of upstream's src/lib/plugins/rename.ts (0.7.0): what is stored under a plugin's old id moves to its
// new one, and a row the new id already has wins. Read receipts were `tracking` and are `email-tracking` now.
const { app, newDatabase } = await loadApp("plugin-rename", `
	export { moveStoredPluginId, moveRenamedPlugins } from "./server/lib/plugins/rename.ts";
	export { getPluginStates } from "./server/lib/plugins/state.ts";
	export { sendPluginOptions } from "./server/lib/plugins/send-options.ts";
`);

const seed = `
	CREATE TABLE IF NOT EXISTS plugin_migrations (plugin_id TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (plugin_id, name));
	INSERT INTO plugin_states (plugin_id, enabled, updated_at) VALUES ('tracking', 0, 1);
	INSERT INTO plugin_migrations (plugin_id, name) VALUES ('tracking', '0000_baseline');
	INSERT INTO plugin_records (id, plugin_id, collection, record_id, data, updated_at) VALUES ('tracking/hosts/a', 'tracking', 'hosts', 'a', '{}', 1);
`;

test("a saved state under the old id still counts before anything moves", async (t) => {
	const { env } = await newDatabase(t, seed);
	assert.equal((await app.getPluginStates(env)).get("email-tracking")?.enabled, false);
});

test("the state, ledger and records move to the new id, and running it again changes nothing", async (t) => {
	const { env, sqlite } = await newDatabase(t, seed);
	await app.moveRenamedPlugins(env.DB);
	await app.moveRenamedPlugins(env.DB);
	assert.deepEqual(sqlite.prepare("SELECT plugin_id, enabled FROM plugin_states").all().map((row) => ({ ...row })), [{ plugin_id: "email-tracking", enabled: 0 }]);
	assert.deepEqual(sqlite.prepare("SELECT plugin_id, name FROM plugin_migrations").all().map((row) => ({ ...row })), [{ plugin_id: "email-tracking", name: "0000_baseline" }]);
	assert.deepEqual(sqlite.prepare("SELECT id, plugin_id FROM plugin_records").all().map((row) => ({ ...row })), [{ id: "email-tracking/hosts/a", plugin_id: "email-tracking" }]);
});

test("a state saved under the new id wins over the old one", async (t) => {
	const { env, sqlite } = await newDatabase(t, `${seed} INSERT INTO plugin_states (plugin_id, enabled, updated_at) VALUES ('email-tracking', 1, 2);`);
	await app.moveStoredPluginId(env.DB, "tracking", "email-tracking");
	assert.deepEqual(sqlite.prepare("SELECT plugin_id, enabled FROM plugin_states").all().map((row) => ({ ...row })), [{ plugin_id: "email-tracking", enabled: 1 }]);
});

test("sends that name the old id keep their read-receipt option", () => {
	assert.deepEqual(app.sendPluginOptions({ pluginOptions: { tracking: { trackOpens: true } } }), { "email-tracking": { trackOpens: true } });
	assert.deepEqual(app.sendPluginOptions({ trackOpens: true }), { "email-tracking": { trackOpens: true } });
});

import assert from "node:assert/strict";
import { test } from "vitest";
import { loadApp } from "./helpers/real-db.mjs";

// Fork-only test of upstream's plugin-email-unified-inbox (870ba2d): the saved choice, its routes, and the
// `mail:unifiedScope` hook that narrows the views over all inboxes.
const { app } = await loadApp("plugin-email-unified-inbox", `
	export { default as plugin } from "./packages/plugin-email-unified-inbox/src/index.ts";
`);

function fakeContext() {
	const records = new Map();
	return {
		storage: {
			get: async (collection, id) => (records.has(`${collection}/${id}`) ? { data: records.get(`${collection}/${id}`) } : null),
			put: async (collection, id, data) => void records.set(`${collection}/${id}`, data),
		},
	};
}
const route = (method) => app.plugin.routes.find((item) => item.method === method && item.path === "choice");
const hook = app.plugin.hooks["mail:unifiedScope"].handler;
const user = { id: "u1" };

// Fork: upstream narrows to the primary inbox until a choice is saved.
test("with nothing chosen the views cover every inbox", async () => {
	const ctx = fakeContext();
	assert.equal(await hook({ userId: "u1", mailboxIds: ["a", "b"], primaryMailboxId: "a" }, ctx), undefined);
	assert.deepEqual(await (await route("GET").handler({ user }, ctx)).json(), { ids: null, sections: null });
});

test("a saved choice narrows the views and keeps the other field", async () => {
	const ctx = fakeContext();
	const put = (body) => route("PUT").handler({ user, request: new Request("http://x", { method: "PUT", body: JSON.stringify(body) }) }, ctx);
	assert.equal((await put({ ids: ["a", "b"] })).status, 200);
	assert.deepEqual(await (await put({ sections: ["/inbox"] })).json(), { ids: ["a", "b"], sections: ["/inbox"] });
	assert.deepEqual(await hook({ userId: "u1", mailboxIds: ["a", "b", "c"], primaryMailboxId: "a" }, ctx), { mailboxIds: ["a", "b"] });
});

test("an empty or malformed choice is refused", async () => {
	const ctx = fakeContext();
	const put = (body) => route("PUT").handler({ user, request: new Request("http://x", { method: "PUT", body: JSON.stringify(body) }) }, ctx);
	assert.equal((await put({ ids: [] })).status, 400);
	assert.equal((await put({ ids: [1, 2] })).status, 400);
});

import assert from "node:assert/strict";
import { test } from "vitest";
import { loadApp } from "./helpers/real-db.mjs";

// The read-receipt plugin against the real migrations, through the same host core uses. Ported from upstream's
// tests/plugin-tracking.test.mjs (0.6.0; plugin-email-tracking.test.mjs in coworkinc/plugin-email-tracking), SQLite only and without the usage check (not ported).
const { app, newDatabase } = await loadApp("plugin-email-tracking", `
	export * as host from "./server/lib/plugins/host.ts";
	export { dispatchPluginRoute } from "./server/lib/plugins/routes.ts";
	export { pluginContext } from "./server/lib/plugins/context.ts";
	export { pixelFallback } from "./server/lib/plugins/pixel-fallback.ts";
	export { sendPluginOptions } from "./server/lib/plugins/send-options.ts";
	export { savePluginState } from "./server/lib/plugins/state.ts";
	export { default as tracking } from "./packages/plugin-email-tracking/src/index.ts";
	export * as service from "./packages/plugin-email-tracking/src/service.ts";
`, {
	mocks: {
		"#plugins/generated": `import tracking from "./packages/plugin-email-tracking/src/index.ts"; export const plugins = [tracking];`,
	},
});

const seed = `
	INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES ('owner', 'owner@example.com', 'x', 'Owner', 'admin', 1), ('other', 'other@example.com', 'x', 'Other', 'user', 1);
	INSERT INTO domains (id, user_id, hostname, zone_id, created_at) VALUES ('domain', 'owner', 'example.com', 'z', 1);
	INSERT INTO mailboxes (id, user_id, domain_id, local_part, type, created_at) VALUES ('mbx', 'owner', 'domain', 'me', 'shared', 1);
	INSERT INTO messages (id, user_id, mailbox_id, direction, from_addr, to_addr, subject, status, created_at) VALUES
		('out', 'owner', 'mbx', 'outbound', 'me@example.com', 'x@example.org', 'S', 'sent', 1),
		('in', 'owner', 'mbx', 'inbound', 'me@example.com', 'x@example.org', 'S', 'received', 1);
`;

test("read receipts: pixel, host, opens, list counts and the opens route", async (t) => {
	const { env: base } = await newDatabase(t, seed);
	const env = { ...base, APP_URL: "https://app.example.net" };
	globalThis.__mailflareNodeEnv = env;
	const ctx = app.pluginContext(env, app.tracking);

	const outgoing = { messageId: "out", from: "Me <me@example.com>", to: "x@example.org", subject: "S", html: "<body>Hi</body>", publicOrigin: undefined };
	assert.equal(await app.host.transformOutgoingHtml(env, { ...outgoing, options: {} }), outgoing.html, "off without the option");
	const html = await app.host.transformOutgoingHtml(env, { ...outgoing, options: app.sendPluginOptions({ trackOpens: true }) });
	const token = /https:\/\/app\.example\.net\/api\/i\/([\w-]+)\.gif/.exec(html)?.[1];
	assert.ok(token, html);
	assert.equal(await app.service.ensureTrackingToken(ctx, "out"), token, "one pixel per message");

	await app.service.setDomainTrackingHost(ctx, "domain", "mail.example.com");
	await app.service.setDomainTrackingHost(ctx, "domain", "pixel.example.com");
	assert.equal(await app.service.getDomainTrackingHost(ctx, "domain"), "pixel.example.com");
	assert.match(await app.host.transformOutgoingHtml(env, { ...outgoing, options: { "email-tracking": { trackOpens: true } } }), /https:\/\/pixel\.example\.com\/api\/i\//);
	await app.service.setDomainTrackingHost(ctx, "domain", null);
	assert.equal(await app.service.getDomainTrackingHost(ctx, "domain"), null);

	const later = new Date(Date.now() + 60_000);
	await app.service.recordOpen(ctx, token, { userAgent: "Mozilla/5.0", asn: 714 }, later);
	assert.equal((await app.service.getMessageTrackingSummary(ctx, "out")).onlyAutomated, true);
	await app.service.recordOpen(ctx, token, { userAgent: "Mozilla/5.0 (Windows NT 10.0) Microsoft Outlook 16", country: "CH", city: "Bern" }, new Date(later.getTime() + 60_000));
	const summary = await app.service.getMessageTrackingSummary(ctx, "out");
	assert.equal(summary.openCount, 1);
	assert.deepEqual(summary.opens.map((open) => open.automated), [false, true]);

	const pixel = await app.dispatchPluginRoute(env, new Request(`https://app.example.net/api/i/${token}.gif`, { headers: { "user-agent": "Thunderbird" } }), "email-tracking", ["pixel", `${token}.gif`], app.pixelFallback);
	assert.equal(pixel.headers.get("content-type"), "image/gif");
	const unknown = await app.dispatchPluginRoute(env, new Request("https://app.example.net/api/i/probe.gif"), "email-tracking", ["pixel", "probe.gif"], app.pixelFallback);
	assert.equal(unknown.status, 200);

	const decorated = await app.host.decorateMessageList(env, { userId: "owner", messages: [{ id: "out", direction: "outbound" }, { id: "in", direction: "inbound" }] });
	assert.ok(decorated.get("out")["email-tracking"].openCount >= 1);
	assert.equal(decorated.has("in"), false);

	const opens = app.tracking.routes.find((route) => route.path === "messages/:messageId/opens");
	const ask = (userId, messageId) => opens.handler({ params: { messageId }, user: { id: userId }, request: new Request("https://app.example.net") }, ctx);
	assert.equal((await ask("owner", "out")).status, 200);
	assert.deepEqual(await (await ask("owner", "in")).json(), { tracking: null });
	assert.equal((await ask("other", "out")).status, 404, "no access to the mailbox");
	base.DB.db.exec(`INSERT INTO mailbox_access (id, mailbox_id, user_id, permission, created_at) VALUES ('grant', 'mbx', 'other', 'read_only', 1);
		INSERT INTO messages (id, user_id, mailbox_id, direction, from_addr, to_addr, subject, status, private_draft, created_at) VALUES ('draft', 'owner', 'mbx', 'outbound', 'me@example.com', 'x@example.org', 'S', 'draft', 1, 1);`);
	assert.equal((await ask("other", "out")).status, 200, "a shared mailbox's sent mail");
	assert.equal((await ask("other", "draft")).status, 404, "another user's draft stays private");
});

test("switched off, the plugin adds no pixel and old pixel addresses still answer", async (t) => {
	const { env: base } = await newDatabase(t, seed);
	const env = { ...base, APP_URL: "https://app.example.net" };
	await app.savePluginState(env, "email-tracking", { enabled: false });
	const outgoing = { messageId: "out", from: "me@example.com", to: "x@example.org", subject: "S", html: "<p>Hi</p>", publicOrigin: undefined };
	assert.equal(await app.host.transformOutgoingHtml(env, { ...outgoing, options: { "email-tracking": { trackOpens: true } } }), "<p>Hi</p>");
	const pixel = await app.dispatchPluginRoute(env, new Request("https://app.example.net/api/i/aaaaaaaaaaaaaaaaaaaaaaaa.gif"), "email-tracking", ["pixel", "aaaaaaaaaaaaaaaaaaaaaaaa.gif"], app.pixelFallback);
	assert.equal(pixel.status, 200);
	assert.equal(pixel.headers.get("content-type"), "image/gif");
	assert.equal((await app.host.decorateMessageList(env, { userId: "owner", messages: [{ id: "out", direction: "outbound" }] })).size, 0);
});

test("the explicit plugin option wins over the older flag", () => {
	assert.deepEqual(app.sendPluginOptions({ trackOpens: false, pluginOptions: { "email-tracking": { trackOpens: true } } }), { "email-tracking": { trackOpens: true } });
	assert.deepEqual(app.sendPluginOptions({ pluginOptions: { other: { a: 1 } } }), { other: { a: 1 } });
	assert.deepEqual(app.sendPluginOptions({}), {});
});

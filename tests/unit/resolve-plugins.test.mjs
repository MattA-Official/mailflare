import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, onTestFinished } from "vitest";
import { root } from "./helpers/paths.mjs";
import { importViolation } from "../../scripts/resolve-plugins-utils.mjs";
import { publishAppIcons, readCatalog, resolvePlugins } from "../../scripts/resolve-plugins.mjs";

// The fork's resolver: packages in this repository only, each app a Nuxt layer.

/** The version an in-repo package has now, so the test follows upstream's releases. */
const versionOf = (dir) => JSON.parse(readFileSync(join(root, "packages", dir, "package.json"), "utf8")).version;

/** A copy of what the resolver reads (packages, the schema, package.json) with its own mailflare.config.json. */
function sandbox(config) {
	const directory = mkdtempSync(join(tmpdir(), "mailflare-resolve-"));
	onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
	cpSync(join(root, "packages"), join(directory, "packages"), { recursive: true, filter: (path) => !path.includes("node_modules") && !path.includes(".guard") });
	cpSync(join(root, "server/db/schema"), join(directory, "server/db/schema"), { recursive: true });
	cpSync(join(root, "package.json"), join(directory, "package.json"));
	if (config !== undefined) writeFileSync(join(directory, "mailflare.config.json"), typeof config === "string" ? config : JSON.stringify(config));
	return directory;
}

test("every app package is a Nuxt layer with a manifest", () => {
	const apps = readCatalog(root).filter((plugin) => plugin.kind === "app");
	assert.deepEqual(apps.map((plugin) => plugin.id).sort(), ["app-booking", "app-calendar", "app-calls", "app-contacts", "app-drive", "app-email", "app-launcher"]);
	for (const plugin of apps) assert.equal(plugin.layer, true, `${plugin.id} has a nuxt.config.ts`);
});

test("the committed list builds the seven apps the fork has today, the Cloudflare calls provider, conversation notes, read receipts and the spam filter", () => {
	const result = resolvePlugins({ root, env: {}, warn: () => undefined });
	assert.deepEqual([...result.ids].sort(), ["app-booking", "app-calendar", "app-calls", "app-contacts", "app-drive", "app-email", "app-launcher", "calls-cloudflare", "email-notes", "email-spamlite", "email-spamml", "email-tracking", "email-unified-inbox"]);
	// SpamLite brings its admin page as a Nuxt layer; SpamML has no screens or routes, so it brings none.
	assert.equal(result.layers.length, 12);
	assert.equal(result.entry, "app-email");
});

test("an app left out of the list brings no layer; no list builds everything", () => {
	const warnings = [];
	const without = resolvePlugins({ root: sandbox({ plugins: { "app-email": versionOf("plugin-app-email"), "app-drive": versionOf("plugin-app-drive") } }), env: {}, warn: (text) => warnings.push(text) });
	assert.deepEqual([...without.ids].sort(), ["app-drive", "app-email"]);
	assert.deepEqual(without.layers.map((path) => path.split(/[\\/]/).at(-1)).sort(), ["plugin-app-drive", "plugin-app-email"]);
	assert.equal(resolvePlugins({ root: sandbox(), env: {}, warn: () => undefined }).ids.length, 13);
	resolvePlugins({ root: sandbox("{ not json"), env: {}, warn: (text) => warnings.push(text) });
	assert.match(warnings.join("\n"), /unreadable, building every plugin/);
});

test("the list must name the version in this repository; nothing is downloaded", () => {
	assert.throws(() => resolvePlugins({ root: sandbox({ plugins: { "app-email": "2.0.0" } }), env: {}, warn: () => undefined }), /asks for app-email 2\.0\.0/);
	assert.throws(() => resolvePlugins({ root: sandbox({ plugins: { "app-elsewhere": "1.0.0" } }), env: {}, warn: () => undefined }), /was not downloaded/);
});

test("an isolated app reaches the system only through the SDK", () => {
	const rules = { dependencies: ["@mailflare/plugin-sdk"], inside: false, app: true, isolated: true, own: "@mailflare/plugin-app-email" };
	assert.match(importViolation("#lib/ids", rules), /isolated app uses the plugin SDK only/);
	assert.match(importViolation("#db/schema", rules), /isolated app/);
	assert.equal(importViolation("@mailflare/plugin-sdk", rules), null);
	assert.equal(importViolation("#lib/ids", { ...rules, isolated: false }), null);
	assert.match(importViolation("@mailflare/plugin-app-drive", rules), /imports another app/);
});

test("each app's icon is copied to public/app-icons; an app without one shows the default", () => {
	const directory = sandbox();
	const catalog = readCatalog(directory);
	const warnings = [];
	publishAppIcons(directory, catalog, (text) => warnings.push(text));
	const icon = (id) => catalog.find((plugin) => plugin.id === id).app.icon;
	assert.equal(icon("app-email"), "/app-icons/app-email.png");
	assert.ok(existsSync(join(directory, "public/app-icons/app-email.png")));
	assert.equal(icon("app-launcher"), "/icon-96.png", "the Launcher is not in the menu and has no icon of its own");
	assert.deepEqual(warnings, []);
});

test("every app's menu label is in the English catalogue", async () => {
	const { readFileSync } = await import("node:fs");
	const english = readFileSync(join(root, "server/lib/i18n/en.json"), "utf8");
	for (const plugin of readCatalog(root).filter((candidate) => candidate.app)) {
		assert.ok(english.includes(`"${plugin.app.labelKey}":`), `${plugin.id}'s ${plugin.app.labelKey}`);
	}
});

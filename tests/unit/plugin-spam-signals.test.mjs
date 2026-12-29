import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterAll as after, test, onTestFinished } from "vitest";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "./helpers/esbuild.mjs";

/* The email:spamSignals hook: what core accepts from a plugin, and what it does to the score. */

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const outDir = mkdtempSync(join(root, "tests", ".tmp-plugin-spam-signals-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
	entryPoints: {
		utils: join(root, "server/lib/plugins/spam-signals-utils.ts"),
		sdk: join(root, "packages/plugin-sdk/src/index.ts"),
		engine: join(root, "server/lib/spam/engine.ts"),
		database: join(root, "tests/unit/helpers/sqlite-database.mjs"),
		migrate: join(root, "tests/unit/helpers/migrate.mjs"),
		db: join(root, "server/db/index.ts"),
	},
	outdir: outDir,
	outExtension: { ".js": ".mjs" },
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node22",
	external: ["better-sqlite3", "drizzle-orm", "drizzle-orm/*"],
	logLevel: "silent",
});

const load = (path) => import(pathToFileURL(join(outDir, path)).href);
const { sanitizeSpamSignals, runSpamSignalHook } = await load("utils.mjs");
const { definePlugin } = await load("sdk.mjs");
const { analyzeSpam } = await load("engine.mjs");
const { SqliteDatabase } = await load("database.mjs");
const { applyMigrations } = await load("migrate.mjs");
const { createDb } = await load("db.mjs");

const signal = (score, id = "s") => ({ id, score, reason: "because" });
const total = (signals) => signals.reduce((sum, item) => sum + item.score, 0);
const event = { subject: "Hi", from: "a@b.example", replyTo: null, text: "body", html: null, attachments: [{ filename: "a.txt", type: "text/plain" }] };
const plugin = (id, handler, capabilities = ["messages:content"], timeout) => ({ id, capabilities, hooks: { "email:spamSignals": { handler, timeout } } });
const run = (plugins, errors = []) => runSpamSignalHook(plugins, event, () => ({}), (id) => errors.push(id));

test("ids are prefixed and a plugin's total stays between -10 and +90", () => {
	assert.deepEqual(sanitizeSpamSignals("x", [signal(12.4)]), [{ id: "x:s", score: 12, reason: "because" }]);
	assert.equal(total(sanitizeSpamSignals("x", [signal(100), signal(100)])), 90);
	assert.equal(total(sanitizeSpamSignals("x", [signal(60), signal(60)])), 90);
	assert.equal(total(sanitizeSpamSignals("x", [signal(-90)])), -10);
	assert.equal(total(sanitizeSpamSignals("x", [signal(60), signal(-30)])), 30);
	assert.equal(total(sanitizeSpamSignals("x", [signal(-30), signal(5)])), -10);
});

test("junk is left out and the count is capped", () => {
	assert.deepEqual(sanitizeSpamSignals("x", "nope"), []);
	assert.deepEqual(sanitizeSpamSignals("x", undefined), []);
	assert.deepEqual(sanitizeSpamSignals("x", [null, 5, { id: "a" }, signal(Number.NaN), signal("9"), { id: "", score: 1, reason: "r" }]), []);
	assert.equal(sanitizeSpamSignals("x", Array.from({ length: 50 }, () => signal(1))).length, 10);
	const [long] = sanitizeSpamSignals("x", [{ id: "i".repeat(500), score: 3, reason: "r".repeat(5000), metadata: { big: "m".repeat(5000) } }]);
	assert.equal(long.id.length, 62);
	assert.equal(long.reason.length, 300);
	assert.equal(long.metadata, undefined);
});

test("only plugins with messages:content are asked, and a failing or slow one adds nothing", async () => {
	let asked = false;
	const errors = [];
	const signals = await run([
		plugin("blind", () => { asked = true; return [signal(10)]; }, []),
		plugin("broken", () => { throw new Error("boom"); }),
		plugin("slow", () => new Promise(() => {}), undefined, 20),
		plugin("meddler", (received) => { received.attachments[0].filename = "changed"; received.subject = "changed"; return []; }),
		plugin("good", (received) => [signal(received.subject === "Hi" && received.attachments[0].filename === "a.txt" ? 7 : 1)]),
	], errors);
	assert.equal(asked, false);
	assert.deepEqual(errors, ["broken", "slow"]);
	assert.deepEqual(signals.map((item) => [item.id, item.score]), [["good:s", 7]]);
	assert.deepEqual(await run([]), []);
});

test("a result that throws while being read adds nothing", async () => {
	const errors = [];
	assert.deepEqual(await run([plugin("trap", () => [{ get id() { throw new Error("trap"); } }])], errors), []);
	assert.deepEqual(errors, ["trap"]);
});

test("the hook needs the capability", () => {
	const hooks = { "email:spamSignals": { handler() {} } };
	assert.throws(() => definePlugin({ id: "nosy", capabilities: [], hooks }), /messages:content/);
	assert.ok(definePlugin({ id: "polite", capabilities: ["messages:content"], hooks }));
});

test("plugin signals count in the score but cannot offset a failed authentication", async (t) => {
	const database = new SqliteDatabase(join(outDir, "spam.sqlite"));
	onTestFinished(() => database.db.close());
	await applyMigrations(database, join(root, "server/db/migrations/sqlite"));
	const now = Math.floor(Date.now() / 1000);
	database.db.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES ('u1', 'k@example.com', 'K', 'x', ?)").run(now);
	const message = { subject: "Hello", text: "Plain note.", html: null, messageId: null, fromAddr: null, toAddr: "k@example.com", ccAddr: null, bccAddr: null, replyTo: null, inReplyTo: null, references: [], date: null, attachments: [{ filename: "a.txt", type: "text/plain", content: new ArrayBuffer(1) }] };
	const analyze = (extra, verdicts = { spf: "pass", dkim: "pass", dmarc: "pass" }) => analyzeSpam(createDb(database), { mailboxId: "mb1", userId: "u1", envelopeFrom: "a@b.example", message, verdicts, ...extra });

	const plain = await analyze({});
	assert.deepEqual(await analyze({ pluginSignals: async () => [] }), plain);
	assert.deepEqual(await analyze({ pluginSignals: async () => { throw new Error("boom"); } }), plain);

	let seen;
	const marked = await analyze({ pluginSignals: async (received) => { seen = received; return [signal(40, "p:spam")]; } });
	assert.equal(seen.from, "a@b.example");
	assert.deepEqual(seen.attachments, [{ filename: "a.txt", type: "text/plain" }]);
	assert.ok(marked.signals.some((item) => item.id === "p:spam"));
	assert.ok(marked.score > plain.score);

	const failed = { spf: "pass", dkim: "pass", dmarc: "fail" };
	const spoofed = await analyze({ pluginSignals: async () => [signal(-10, "p:ham")] }, failed);
	assert.equal(spoofed.verdict, "spam");
});

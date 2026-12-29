import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll as after, test, onTestFinished } from "vitest";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "./helpers/esbuild.mjs";

/* The plugin with a stand-in model, then with the real one. */

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const plugin = join(root, "packages/plugin-email-spamml");
const manifest = JSON.parse(readFileSync(join(plugin, "package.json"), "utf8"));
const outDir = mkdtempSync(join(tmpdir(), "plugin-email-spamml-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

async function load(name, entry, plugins = []) {
	const outfile = join(outDir, `${name}.mjs`);
	await build({ entryPoints: [entry], outfile, bundle: true, platform: "node", format: "esm", target: "node20", tsconfig: join(root, "tsconfig.json"), logLevel: "silent", plugins });
	return import(pathToFileURL(outfile).href);
}

const fakeModel = {
	name: "fake-model",
	setup(builder) {
		builder.onResolve({ filter: /spam-model\.js$/ }, () => ({ path: "spamml", namespace: "fake" }));
		builder.onLoad({ filter: /.*/, namespace: "fake" }, () => ({ contents: "export const score = (email) => { globalThis.__seen = email; return globalThis.__result; }; export const fingerprint = ({ subject, text }) => [...new Set(`${subject} ${text}`.split(/\\s+/).map((word) => word.length * 1000 + word.charCodeAt(0)))].sort((a, b) => a - b);" }));
	},
};
const entry = join(plugin, "src", "index.ts");
const { default: definition } = await load("fake", entry, [fakeModel]);

const result = (probability, extra = {}) => ({ probability, flagged: probability >= 0.99, kind: probability >= 0.99 ? "spam" : "ham", threshold: 0.99, reasons: probability >= 0.99 ? ["Contains a form"] : [], ...extra });
const event = { subject: "Secret subject", from: "a@b.example", replyTo: null, text: "Secret body", html: null, attachments: [{ filename: "a.txt", type: "text/plain" }] };

function context(mode) {
	const records = new Map();
	let settings = mode ? { mode } : {};
	return {
		records,
		log: () => {},
		settings: { get: async () => ({ mode: "observe", ...settings }), set: async (patch) => { settings = { ...settings, ...patch }; } },
		storage: {
			get: async (_collection, id) => (records.has(id) ? { id, data: records.get(id) } : null),
			put: async (_collection, id, data) => { records.set(id, structuredClone(data)); },
			list: async () => [...records].map(([id, data]) => ({ id, data })),
		},
	};
}

const handle = (ctx) => definition.hooks["email:spamSignals"].handler(event, ctx);
const route = (method) => definition.routes.find((item) => item.method === method);

test("the definition matches the manifest", () => {
	const meta = manifest.mailflare;
	assert.equal(definition.id, meta.id);
	assert.equal(definition.version, manifest.version);
	assert.equal(definition.mailflare, meta.mailflare);
	assert.deepEqual(definition.capabilities, meta.capabilities);
	assert.deepEqual(definition.requires, Object.keys(meta.requires));
	assert.deepEqual(Object.keys(manifest.dependencies), ["@mailflare/plugin-sdk"]);
});

test("observe mode: no score, and only numbers are kept", async () => {
	const ctx = context("observe");
	for (const probability of [0.999, 0.7, 0.3, 0.001]) {
		globalThis.__result = result(probability);
		assert.deepEqual(await handle(ctx), []);
	}
	assert.deepEqual([...ctx.records.values()], [{ total: 4, flagged: 1, suspicious: 1, unsure: 1, ordinary: 1, phishing: 0 }]);
	assert.ok(!JSON.stringify([...ctx.records]).includes("Secret"));
	assert.equal(globalThis.__seen.fromAddr, "a@b.example");
});

test("observe is the default (fork)", async () => {
	globalThis.__result = result(0.999);
	assert.deepEqual(await handle(context()), []);
	assert.equal(definition.settingsSchema.mode.default, "observe");
});

test("score mode gives the agreed points", async () => {
	const ctx = context("score");
	const points = async (probability, extra) => {
		globalThis.__result = result(probability, extra);
		return (await handle(ctx)).map((signal) => [signal.id, signal.score]);
	};
	assert.deepEqual(await points(0.999), [["model_spam", 90]]);
	assert.deepEqual(await points(0.98), [["model_suspicious", 45]]);
	assert.deepEqual(await points(0.9), [["model_suspicious", 25]]);
	assert.deepEqual(await points(0.5), [["model_suspicious", 15]]);
	assert.deepEqual(await points(0.499), []);
	assert.deepEqual(await points(0.021), []);
	assert.deepEqual(await points(0.02), [["model_ham", -8]]);
});

test("the model is told to trust a From address only after a passed check", async () => {
	globalThis.__result = result(0.999);
	const told = async (sender) => {
		await definition.hooks["email:spamSignals"].handler({ ...event, sender }, context());
		return [globalThis.__seen.senderVerified, globalThis.__seen.trustedSenders];
	};
	const facts = { address: "a@b.example", verified: true, known: false, reported: false };
	assert.deepEqual(await told(undefined), [false, []], "an older Mailflare sends nothing");
	assert.deepEqual(await told(facts), [true, []]);
	assert.deepEqual(await told({ ...facts, known: true }), [true, ["a@b.example"]]);
	assert.deepEqual(await told({ ...facts, known: true, verified: false }), [false, []]);
	assert.deepEqual(await told({ ...facts, known: true, reported: true }), [false, []]);
});

test("a trusted sender adds no points, and is still counted", async () => {
	const ctx = context("score");
	for (const probability of [0.999, 0.7]) {
		globalThis.__result = result(probability, { flagged: false, trusted: true });
		assert.deepEqual(await handle(ctx), [], String(probability));
	}
	globalThis.__result = result(0.001, { trusted: true });
	assert.deepEqual((await handle(ctx)).map((signal) => signal.score), [-8]);
	assert.deepEqual([...ctx.records.values()], [{ total: 3, flagged: 0, suspicious: 0, unsure: 2, ordinary: 1, phishing: 0 }]);
});

test("a count that cannot be saved does not stop the score", async () => {
	const ctx = context("score");
	ctx.storage.put = async () => { throw new Error("database away"); };
	globalThis.__result = result(0.999);
	assert.equal((await handle(ctx))[0].score, 90);
});

test("the primary admin can read the counts and change the mode", async () => {
	const ctx = context();
	const put = (body) => route("PUT").handler({ request: new Request("http://x/", { method: "PUT", body }) }, ctx);
	assert.equal(route("GET").permission, "primary");
	assert.equal(route("PUT").permission, "primary");
	assert.equal((await put('{"mode":"delete"}')).status, 400);
	assert.equal((await put("not json")).status, 400);
	assert.equal((await (await put('{"mode":"score"}')).json()).mode, "score");
	assert.equal((await (await route("GET").handler({}, ctx)).json()).mode, "score");
});

test("clicks teach one mailbox, and a flag marked Not spam is counted", async () => {
	const ctx = context("score");
	const feedback = (classification, extra = {}) => definition.hooks["email:spamFeedback"].handler({ messageId: "m", mailboxId: "mb1", classification, subject: event.subject, from: event.from, text: event.text, html: null, signals: [], ...extra }, ctx);
	const points = async (mailboxId, sender, extra = {}) => {
		globalThis.__result = result(0.3, extra);
		return (await definition.hooks["email:spamSignals"].handler({ ...event, mailboxId, sender }, ctx)).map((signal) => [signal.id, signal.score]);
	};
	const proven = { address: event.from, verified: true, known: false, reported: false };
	await feedback("spam");
	assert.deepEqual(await points("mb1"), [["learned_spam", 60]]);
	assert.deepEqual(await points("mb2"), [], "another mailbox");
	assert.deepEqual(await points("mb1", { ...proven, known: true }), [], "a proven sender you know");
	await feedback("ham", { signals: [{ id: "email-spamml:model_spam", score: 90 }] });
	assert.deepEqual(await points("mb1", proven, { probability: 0.999, flagged: true }), [["learned_ham", -8]], "the newest answer wins");
	assert.deepEqual(await points("mb1", undefined, { probability: 0.999, flagged: true }), [["model_spam", 90]], "an unproven sender gets no benefit");
	assert.equal([...ctx.records.values()].find((record) => "total" in record).mistaken, 1);
	assert.ok(!JSON.stringify([...ctx.records]).includes("Secret"));
});

const core = join(root, "server", "lib", "plugins", "spam-signals-utils.ts");
test("core accepts the plugin's signals", { skip: !existsSync(core) && "this Mailflare has no email:spamSignals hook" }, async () => {
	const { runSpamSignalHook } = await load("core", core);
	globalThis.__result = result(0.999);
	const signals = await runSpamSignalHook([definition], event, () => context("score"), (_id, error) => assert.fail(error));
	assert.deepEqual(signals.map((signal) => [signal.id, signal.score]), [["email-spamml:model_spam", 90]]);
});

test("the included model scores an obvious phish", async () => {
	const { default: real } = await load("real", entry);
	const signals = await real.hooks["email:spamSignals"].handler({
		...event,
		subject: "Urgent: your account has been suspended",
		from: "PayPal Security <service@secure-update-center.top>",
		text: null,
		html: '<p>Dear customer,</p><p>Verify your password within 24 hours or your account will be closed.</p><p><a href="http://192.0.2.7/paypal/login">https://www.paypal.com/verify</a></p>',
		attachments: [],
	}, context("score"));
	assert.equal(signals[0]?.score, 90);
});

const engine = join(root, "server", "lib", "spam", "engine.ts");
test("with the real model and Mailflare's checks, only proven and trusted senders are let off", { skip: !existsSync(engine) && "this Mailflare has no basic spam checks" }, async (t) => {
	// Inside the checkout, so that the packages left out of the bundle can be found.
	const dir = mkdtempSync(join(root, "tests", ".tmp-plugin-email-spamml-"));
	onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
	const points = { engine: "server/lib/spam/engine.ts", utils: "server/lib/plugins/spam-signals-utils.ts", database: "tests/unit/helpers/sqlite-database.mjs", migrate: "tests/unit/helpers/migrate.mjs", db: "server/db/index.ts", feedback: "server/lib/spam/basic-feedback.ts", plugin: entry };
	await build({ entryPoints: Object.fromEntries(Object.entries(points).map(([name, path]) => [name, name === "plugin" ? path : join(root, path)])), outdir: dir, outExtension: { ".js": ".mjs" }, bundle: true, platform: "node", format: "esm", target: "node22", tsconfig: join(root, "tsconfig.json"), external: ["better-sqlite3", "drizzle-orm", "drizzle-orm/*"], logLevel: "silent" });
	const from = (name) => import(pathToFileURL(join(dir, `${name}.mjs`)).href);
	const [{ analyzeSpam }, { runSpamSignalHook }, { SqliteDatabase }, { applyMigrations }, { createDb }, { applyBasicSpamFeedback }, { default: real }] = await Promise.all(["engine", "utils", "database", "migrate", "db", "feedback", "plugin"].map(from));
	const database = new SqliteDatabase(join(dir, "mail.sqlite"));
	onTestFinished(() => database.db.close());
	await applyMigrations(database, join(root, "server/db/migrations/sqlite"));
	const now = Math.floor(Date.now() / 1000);
	const insert = (table, row) => database.db.prepare(`INSERT INTO ${table} (${Object.keys(row).join(", ")}) VALUES (${Object.keys(row).map(() => "?").join(", ")})`).run(...Object.values(row));
	insert("users", { id: "u1", email: "k@example.com", name: "K", password_hash: "x", created_at: now });
	insert("domains", { id: "d1", user_id: "u1", hostname: "example.com", zone_id: "z", created_at: now });
	insert("mailboxes", { id: "mb1", user_id: "u1", domain_id: "d1", local_part: "k", created_at: now });
	const db = createDb(database);

	const text = "Dear customer,\nVerify your password within 24 hours or your account will be closed.\nhttp://192.0.2.7/login";
	const html = '<p>Dear customer,</p><p>Verify your password within 24 hours or your account will be closed.</p><p><a href="http://192.0.2.7/login">Verify now</a></p>';
	const subject = "Urgent: your account has been suspended";
	const pass = { spf: "pass", dkim: "pass", dmarc: "pass" };
	const spam = async (address, { verdicts = pass, body = { text, html } } = {}) => (await analyzeSpam(db, {
		mailboxId: "mb1", userId: "u1", envelopeFrom: address, verdicts, strictness: "strict",
		pluginSignals: (received) => runSpamSignalHook([real], received, () => context("score"), (_id, error) => assert.fail(error)),
		message: { subject, text: null, html: null, ...body, fromAddr: address, replyTo: null, attachments: [] },
	})).verdict === "spam";

	for (const body of [{ text }, { html }, { text, html }]) {
		const kind = Object.keys(body).join("+");
		assert.equal(await spam("noreply@github.com", { body }), false, kind);
		assert.equal(await spam("noreply@github.com", { body, verdicts: { dmarc: "fail" } }), true, `${kind}, failed DMARC`);
		assert.equal(await spam("noreply@github.com", { body, verdicts: {} }), true, `${kind}, no result`);
		assert.equal(await spam("noreply@github-login.example", { body }), true, `${kind}, lookalike`);
	}

	const bank = "Harbor Bank <alerts@harborbank.example>";
	assert.equal(await spam(bank), true);
	insert("contacts", { id: "c1", user_id: "u1", email: "alerts@harborbank.example", source: "manual", created_at: now });
	assert.equal(await spam(bank), false, "a saved contact");
	assert.equal(await spam(bank, { verdicts: {} }), true, "a forged contact gets no benefit");

	const message = (id, address) => insert("messages", { id, user_id: "u1", mailbox_id: "mb1", direction: "inbound", from_addr: address, to_addr: "k@example.com", status: "spam", created_at: now });
	const mark = (id, classification) => applyBasicSpamFeedback(db, { id: "u1" }, id, classification, { canManage: true });
	const shop = "news@corner-shop.example";
	assert.equal(await spam(shop), true);
	message("m1", shop);
	await mark("m1", "ham");
	assert.equal(await spam(shop), false, "Not spam");
	assert.equal(await spam(shop, { verdicts: {} }), true);

	message("m2", "noreply@github.com");
	await mark("m2", "spam");
	assert.equal(await spam("noreply@github.com"), true, "a report beats the built-in list");
});

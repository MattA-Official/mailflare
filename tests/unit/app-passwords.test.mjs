import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterAll as after, test, onTestFinished } from "vitest";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "./helpers/esbuild.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const outDir = mkdtempSync(join(root, "tests", ".tmp-app-passwords-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
	stdin: {
		contents: `
			export { generateAppPassword, generateApiKey } from "./server/lib/api-keys.ts";
			export { clearApiKeyVerificationCache } from "./server/lib/api/find-api-key.ts";
			export { authenticateApiRequest } from "./server/lib/api/key-auth.ts";
			export { authenticateAppPassword, authenticateAppPasswordRequest, availableAppPasswordProtocols, isSecureAppPasswordTransport } from "./server/lib/auth/app-passwords.ts";
			export { handleJmapRequest } from "./packages/plugin-app-email/src/jmap/handler.ts";
			export { appPasswordGuessKey } from "./server/lib/auth/app-passwords.ts";
			export { deleteUserSessions } from "./server/lib/auth/session.ts";
			export { API_KEY_SCOPES, APP_PASSWORD_PROTOCOLS } from "./server/lib/api/scopes.ts";
			export { SqliteDatabase } from "./tests/unit/helpers/sqlite-database.mjs";
			export { applyMigrations } from "./tests/unit/helpers/migrate.mjs";
		`,
		resolveDir: root,
		sourcefile: "app-passwords-entry.ts",
	},
	outfile: join(outDir, "entry.mjs"),
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node22",
	packages: "external",
	alias: { "cloudflare:workers": "./tests/unit/helpers/cloudflare-workers.mjs" },
	logLevel: "silent",
});

const {
	generateAppPassword,
	generateApiKey,
	clearApiKeyVerificationCache,
	authenticateApiRequest,
	authenticateAppPassword,
	authenticateAppPasswordRequest,
	availableAppPasswordProtocols,
	isSecureAppPasswordTransport,
	deleteUserSessions,
	handleJmapRequest,
	appPasswordGuessKey,
	API_KEY_SCOPES,
	APP_PASSWORD_PROTOCOLS,
	SqliteDatabase,
	applyMigrations,
} = await import(pathToFileURL(join(outDir, "entry.mjs")).href);

async function fixture(t, extraEnv = {}) {
	clearApiKeyVerificationCache();
	const database = new SqliteDatabase(":memory:");
	onTestFinished(() => {
		database.db.close();
		clearApiKeyVerificationCache();
	});
	await applyMigrations(database, join(root, "server/db/migrations/sqlite"));
	for (const id of ["u1", "u2"]) database.db.prepare("INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, 'User', 'x', 'user', 1)").run(id, `${id}@one.test`);
	return { database, env: { DB: database, ...extraEnv } };
}

async function addKey(database, { id, userId = "u1", kind = "app", scopes = ["dav"], issued }) {
	const key = issued ?? (kind === "legacy" || kind === "mcp" || kind === "device" ? await generateApiKey() : await generateAppPassword());
	database.db
		.prepare("INSERT INTO api_keys (id, user_id, name, prefix, key_hash, key_sha256, kind, scopes, created_at) VALUES (?, ?, 'k', ?, ?, ?, ?, ?, 1)")
		.run(id, userId, key.prefix, key.hash, key.sha256, kind, JSON.stringify(scopes));
	return key;
}

const lastUsed = (database, id) => database.db.prepare("SELECT last_used_at, last_used_protocol, last_used_ip FROM api_keys WHERE id = ?").get(id);
const keyIds = (database) => database.db.prepare("SELECT id FROM api_keys ORDER BY id").all().map((row) => row.id);
const basic = (password, user = "me@example.test") => `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;

test("the app protocols are separate from the general API key scopes", () => {
	assert.deepEqual([...APP_PASSWORD_PROTOCOLS], ["jmap", "dav", "imap", "submission"]);
	for (const protocol of ["dav", "imap", "submission"]) assert.equal(API_KEY_SCOPES.includes(protocol), false);
});

test("only protocols the server can serve are offered", async (t) => {
	const { env } = await fixture(t);
	assert.deepEqual(await availableAppPasswordProtocols(env), ["jmap"]);
});

test("an app password works for its protocol only, never for another", async (t) => {
	const { database, env } = await fixture(t);
	const key = await addKey(database, { id: "dav", scopes: ["dav"] });
	assert.equal((await authenticateAppPassword(env, { secret: key.fullKey, protocol: "caldav", clientIp: "203.0.113.5" }))?.keyId, "dav");
	assert.equal((await authenticateAppPassword(env, { secret: key.fullKey, protocol: "carddav", clientIp: null }))?.keyId, "dav");
	assert.equal(await authenticateAppPassword(env, { secret: key.fullKey, protocol: "imap", clientIp: null }), null);
	assert.equal(await authenticateAppPassword(env, { secret: key.fullKey, protocol: "submission", clientIp: null }), null);
	assert.equal(await authenticateAppPassword(env, { secret: key.fullKey, protocol: "jmap", clientIp: null }), null);
});

test("older keys and device keys are not app passwords", async (t) => {
	const { database, env } = await fixture(t);
	const legacy = await addKey(database, { id: "old", kind: "legacy", scopes: ["jmap"] });
	const device = await addKey(database, { id: "dev", kind: "device", scopes: ["jmap"] });
	const sneaky = await addKey(database, { id: "sneaky", kind: "legacy", scopes: ["dav"] });
	for (const key of [legacy, device, sneaky]) {
		assert.equal(await authenticateAppPassword(env, { secret: key.fullKey, protocol: "caldav", clientIp: null }), null);
		assert.equal(await authenticateAppPassword(env, { secret: key.fullKey, protocol: "jmap", clientIp: null }), null);
	}
});

test("spaces and dashes typed from the grouped display are ignored", async (t) => {
	const { database, env } = await fixture(t);
	const key = await addKey(database, { id: "dav", scopes: ["dav"] });
	const grouped = key.fullKey.match(/.{4}/g).join(" ");
	const dashed = key.fullKey.match(/.{4}/g).join("-");
	assert.equal((await authenticateAppPassword(env, { secret: grouped, protocol: "caldav", clientIp: null }))?.keyId, "dav");
	assert.equal((await authenticateAppPassword(env, { secret: dashed, protocol: "caldav", clientIp: null }))?.keyId, "dav");
	assert.equal(await authenticateAppPassword(env, { secret: "", protocol: "caldav", clientIp: null }), null);
	assert.equal(await authenticateAppPassword(env, { secret: " - ", protocol: "caldav", clientIp: null }), null);
});

test("the account password is never accepted", async (t) => {
	const { database, env } = await fixture(t);
	await addKey(database, { id: "dav", scopes: ["dav"] });
	database.db.prepare("UPDATE users SET password_hash = ? WHERE id = 'u1'").run("$2b$12$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyz01234");
	assert.equal(await authenticateAppPassword(env, { secret: "correct horse battery", protocol: "caldav", clientIp: null }), null);
});

test("a disabled user's app password stops working", async (t) => {
	const { database, env } = await fixture(t);
	const key = await addKey(database, { id: "dav", scopes: ["dav"] });
	database.db.prepare("UPDATE users SET disabled = 1 WHERE id = 'u1'").run();
	assert.equal(await authenticateAppPassword(env, { secret: key.fullKey, protocol: "caldav", clientIp: null }), null);
});

test("last protocol and IP are recorded, at most once a minute", async (t) => {
	const { database, env } = await fixture(t);
	const key = await addKey(database, { id: "dav", scopes: ["dav"] });
	assert.deepEqual({ ...lastUsed(database, "dav") }, { last_used_at: null, last_used_protocol: null, last_used_ip: null });
	await authenticateAppPassword(env, { secret: key.fullKey, protocol: "caldav", clientIp: "203.0.113.5" });
	const first = lastUsed(database, "dav");
	assert.equal(first.last_used_protocol, "caldav");
	assert.equal(first.last_used_ip, "203.0.113.5");
	assert.ok(first.last_used_at);
	await authenticateAppPassword(env, { secret: key.fullKey, protocol: "carddav", clientIp: "198.51.100.9" });
	assert.deepEqual({ ...lastUsed(database, "dav") }, { ...first });
	database.db.prepare("UPDATE api_keys SET last_used_at = last_used_at - 120 WHERE id = 'dav'").run();
	await authenticateAppPassword(env, { secret: key.fullKey, protocol: "carddav", clientIp: "198.51.100.9" });
	assert.equal(lastUsed(database, "dav").last_used_protocol, "carddav");
	assert.equal(lastUsed(database, "dav").last_used_ip, "198.51.100.9");
});

test("a key refused for its scope records no use", async (t) => {
	const { database, env } = await fixture(t);
	const key = await addKey(database, { id: "dav", scopes: ["dav"] });
	await authenticateAppPassword(env, { secret: key.fullKey, protocol: "imap", clientIp: "203.0.113.5" });
	assert.equal(lastUsed(database, "dav").last_used_at, null);
});

test("JMAP keeps accepting an app password and records the protocol", async (t) => {
	const { database, env } = await fixture(t);
	const key = await addKey(database, { id: "mail", scopes: ["jmap"] });
	const request = new Request("https://mail.example/jmap/api", { headers: { Authorization: basic(key.fullKey), "cf-connecting-ip": "203.0.113.7" } });
	const auth = await authenticateApiRequest(env, request, "jmap");
	assert.equal(auth?.keyId, "mail");
	assert.equal(auth?.keyKind, "app");
	assert.equal(lastUsed(database, "mail").last_used_protocol, "jmap");
	assert.equal(lastUsed(database, "mail").last_used_ip, "203.0.113.7");
});

test("the HTTP helper takes Basic credentials over HTTPS", async (t) => {
	const { database, env } = await fixture(t);
	const key = await addKey(database, { id: "dav", scopes: ["dav"] });
	const ok = await authenticateAppPasswordRequest(env, new Request("https://mail.example/dav/", { headers: { Authorization: basic(key.fullKey) } }), "caldav");
	assert.equal(ok.keyId, "dav");
	const noHeader = await authenticateAppPasswordRequest(env, new Request("https://mail.example/dav/"), "caldav");
	assert.equal(noHeader, null);
	const bearer = await authenticateAppPasswordRequest(env, new Request("https://mail.example/dav/", { headers: { Authorization: `Bearer ${key.fullKey}` } }), "caldav");
	assert.equal(bearer, null);
	const wrong = await authenticateAppPasswordRequest(env, new Request("https://mail.example/dav/", { headers: { Authorization: basic("not-the-password") } }), "caldav");
	assert.equal(wrong, null);
	const garbage = await authenticateAppPasswordRequest(env, new Request("https://mail.example/dav/", { headers: { Authorization: "Basic !!!" } }), "caldav");
	assert.equal(garbage, null);
	const noColon = await authenticateAppPasswordRequest(env, new Request("https://mail.example/dav/", { headers: { Authorization: `Basic ${Buffer.from(key.fullKey).toString("base64")}` } }), "carddav");
	assert.equal(noColon, null);
});

test("credentials sent over plain HTTP are refused without looking them up", async (t) => {
	const { database, env } = await fixture(t);
	const key = await addKey(database, { id: "dav", scopes: ["dav"] });
	const result = await authenticateAppPasswordRequest(env, new Request("http://mail.example/dav/", { headers: { Authorization: basic(key.fullKey) } }), "caldav");
	assert.equal(result, "insecure");
	assert.equal(lastUsed(database, "dav").last_used_at, null);
});

test("Workers trust the request URL, not a client-set loopback header", () => {
	assert.equal(isSecureAppPasswordTransport({}, new Request("https://mail.example/dav/")), true);
	assert.equal(isSecureAppPasswordTransport({}, new Request("http://mail.example/dav/", { headers: { "x-mailflare-client-ip": "127.0.0.1", "x-forwarded-proto": "https" } })), false);
});

test("the per-IP guess limiter runs only for a password this isolate has not verified", async (t) => {
	const calls = [];
	let allow = true;
	const limiter = { limit: async ({ key }) => { calls.push(key); return { success: allow }; } };
	const { database, env } = await fixture(t, { DEVICE_LOGIN_RATE_LIMIT: limiter });
	const key = await addKey(database, { id: "dav", scopes: ["dav"] });
	const request = (password) => new Request("https://mail.example/dav/", { headers: { Authorization: basic(password), "cf-connecting-ip": "203.0.113.5" } });

	assert.equal((await authenticateAppPasswordRequest(env, request(key.fullKey), "caldav")).keyId, "dav");
	assert.deepEqual(calls, ["app-auth:ip:203.0.113.5"]);
	assert.equal((await authenticateAppPasswordRequest(env, request(key.fullKey), "caldav")).keyId, "dav");
	assert.equal(calls.length, 1, "a verified password skips the limiter");

	allow = false;
	assert.equal(await authenticateAppPasswordRequest(env, request("guess-guess-guess"), "caldav"), "throttled");
	assert.equal(calls.length, 2);
	assert.equal((await authenticateAppPasswordRequest(env, request(key.fullKey), "caldav")).keyId, "dav", "the real client is not locked out by a guesser's bucket");
});

test("a limiter that throws does not lock everyone out", async (t) => {
	const { database, env } = await fixture(t, { DEVICE_LOGIN_RATE_LIMIT: { limit: async () => { throw new Error("down"); } } });
	const key = await addKey(database, { id: "dav", scopes: ["dav"] });
	const result = await authenticateAppPasswordRequest(env, new Request("https://mail.example/dav/", { headers: { Authorization: basic(key.fullKey) } }), "caldav");
	assert.equal(result.keyId, "dav");
});

test("deleteUserSessions revokes every key of that user and nobody else's", async (t) => {
	const { database, env } = await fixture(t);
	await addKey(database, { id: "app-dav", kind: "app", scopes: ["dav"] });
	await addKey(database, { id: "app-jmap", kind: "app", scopes: ["jmap"] });
	await addKey(database, { id: "device", kind: "device", scopes: ["jmap"] });
	await addKey(database, { id: "old-jmap", kind: "legacy", scopes: ["jmap"] });
	await addKey(database, { id: "old-mixed", kind: "legacy", scopes: ["send", "jmap"] });
	await addKey(database, { id: "api-read", kind: "legacy", scopes: ["read", "send"] });
	await addKey(database, { id: "api-cal", kind: "legacy", scopes: ["calendar:read"] });
	await addKey(database, { id: "mcp", kind: "mcp", scopes: ["mcp:read"] });
	await addKey(database, { id: "other-app", userId: "u2", kind: "app", scopes: ["dav"] });
	await addKey(database, { id: "other-jmap", userId: "u2", kind: "legacy", scopes: ["jmap"] });

	await deleteUserSessions(env, "u1");
	assert.deepEqual(keyIds(database), ["other-app", "other-jmap"]);
});

test("revoking more than D1's 100 bound parameters of app passwords still ends every session", async (t) => {
	const { database, env } = await fixture(t);
	const insert = database.db.prepare("INSERT INTO api_keys (id, user_id, name, prefix, key_hash, key_sha256, kind, scopes, created_at) VALUES (?, 'u1', 'k', ?, 'h', ?, 'app', '[\"dav\"]', 1)");
	for (let index = 0; index < 150; index += 1) insert.run(`app-${index}`, `p${index}`, `sha-${index}`);
	database.db.prepare("INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES ('s1', 'u1', 'th', 4102444800, 1)").run();
	// D1 refuses a statement with more than 100 bound parameters; the in-memory SQLite does not.
	const prepare = database.prepare.bind(database);
	database.prepare = (sql) => {
		const statement = prepare(sql);
		const bind = statement.bind.bind(statement);
		statement.bind = (...values) => {
			if (values.length > 100) throw new Error(`D1: too many SQL variables (${values.length})`);
			return bind(...values);
		};
		return statement;
	};
	await deleteUserSessions(env, "u1");
	assert.deepEqual(keyIds(database), []);
	assert.equal(database.db.prepare("SELECT count(*) AS n FROM sessions WHERE user_id = 'u1'").get().n, 0);
});

test("revoking everything for a user with no keys is a no-op", async (t) => {
	const { database, env } = await fixture(t);
	await deleteUserSessions(env, "u1");
	assert.deepEqual(keyIds(database), []);
});

test("a revoked app password stops working at once, even from a warm cache", async (t) => {
	const { database, env } = await fixture(t);
	const key = await addKey(database, { id: "dav", scopes: ["dav"] });
	assert.equal((await authenticateAppPassword(env, { secret: key.fullKey, protocol: "caldav", clientIp: null }))?.keyId, "dav");
	await deleteUserSessions(env, "u1");
	assert.equal(await authenticateAppPassword(env, { secret: key.fullKey, protocol: "caldav", clientIp: null }), null);
});

test("2FA enable, passkey recovery, admin reset, v1 admin reset and password reset all revoke through deleteUserSessions", () => {
	for (const file of ["server/lib/auth/mfa.ts", "server/handlers/api/auth/passkey/setup/verify/route.ts", "server/handlers/api/accounts/[id]/route.ts", "server/handlers/api/v1/accounts/[id]/utils.ts", "server/lib/auth/password-reset.ts", "server/handlers/api/settings/password/route.ts"]) {
		assert.match(readFileSync(join(root, file), "utf8"), /deleteUserSessions\(/, file);
	}
});

test("the guess limiter buckets IPv6 by /64, maps IPv4-in-IPv6, and never shares an unknown bucket", () => {
	const key = (ip, secret = "abcdefghijklmnop") => appPasswordGuessKey(ip, secret);
	assert.equal(key("203.0.113.5"), "app-auth:ip:203.0.113.5");
	assert.equal(key("::ffff:203.0.113.5"), key("203.0.113.5"));
	assert.equal(key("2001:db8:1:2:aaaa:bbbb:cccc:dddd"), key("2001:0db8:0001:0002::1"));
	assert.equal(key("[2001:DB8:1:2::9]"), key("2001:db8:1:2::1"));
	assert.notEqual(key("2001:db8:1:3::1"), key("2001:db8:1:2::1"));
	const noIpA = key(null, "AAAAzzzzzzzzzzzz");
	const noIpB = key(null, "BBBBzzzzzzzzzzzz");
	assert.notEqual(noIpA, noIpB);
	assert.equal(key(null, "AAAAzzyyyyyyyyyy"), noIpA, "guesses at one key share a bucket");
	assert.equal(noIpA.includes("unknown"), false);
	assert.equal(noIpA.includes("ip:"), false);
});

test("without an IP the helper limits per key instead of sharing one bucket", async (t) => {
	const calls = [];
	const limiter = { limit: async ({ key }) => { calls.push(key); return { success: !key.includes("ZZZZ") }; } };
	const { database, env } = await fixture(t, { DEVICE_LOGIN_RATE_LIMIT: limiter });
	const key = await addKey(database, { id: "dav", scopes: ["dav"] });
	const request = (password) => new Request("https://mail.example/dav/", { headers: { Authorization: basic(password) } });
	assert.equal(await authenticateAppPasswordRequest(env, request("ZZZZ-guess-guess"), "caldav"), "throttled");
	assert.equal((await authenticateAppPasswordRequest(env, request(key.fullKey), "caldav")).keyId, "dav", "another key's bucket is not spent");
	assert.equal(calls.length, 2);
	assert.notEqual(calls[0], calls[1]);
});

const jmapGet = (headers, url = "https://mail.example/jmap/session") => handleJmapRequest(new Request(url, { headers }), nodeEnv);
let nodeEnv;

test("JMAP Basic still works over plain HTTP, is rate limited, and Bearer is unaffected", async (t) => {
	const previous = process.env.TRUST_PROXY;
	delete process.env.TRUST_PROXY;
	onTestFinished(() => { if (previous === undefined) delete process.env.TRUST_PROXY; else process.env.TRUST_PROXY = previous; });
	let allow = true;
	const calls = [];
	const limiter = { limit: async ({ key }) => { calls.push(key); return { success: allow }; } };
	const { database, env } = await fixture(t, { MAILFLARE_RUNTIME: "node", DEVICE_LOGIN_RATE_LIMIT: limiter });
	nodeEnv = env;
	const old = await addKey(database, { id: "old", kind: "legacy", scopes: ["send", "jmap"] });
	const plain = (auth) => ({ Authorization: auth, host: "mail.example.com", "x-mailflare-client-ip": "203.0.113.5" });
	// Plain HTTP Basic keeps working for existing clients (Docker/LAN), as before app passwords.
	const plainHttp = await jmapGet(plain(basic(old.fullKey)), "http://mail.example.com/jmap/session");
	assert.equal(plainHttp.status, 200);
	assert.equal(lastUsed(database, "old").last_used_protocol, "jmap");
	// Bearer is not Basic and keeps working.
	assert.equal((await jmapGet(plain(`Bearer ${old.fullKey}`), "http://mail.example.com/jmap/session")).status, 200);
	// Behind a trusted TLS proxy Basic works; a first sight of the secret spends the budget, later ones do not.
	clearApiKeyVerificationCache();
	process.env.TRUST_PROXY = "1";
	const proxied = { ...plain(basic(old.fullKey)), "x-forwarded-proto": "https" };
	assert.equal((await jmapGet(proxied, "http://mail.example.com/jmap/session")).status, 200);
	assert.equal((await jmapGet(proxied, "http://mail.example.com/jmap/session")).status, 200);
	assert.equal(calls.length, 2);
	allow = false;
	const guess = await jmapGet({ ...proxied, Authorization: basic("not-a-real-key-123") }, "http://mail.example.com/jmap/session");
	assert.equal(guess.status, 429);
	assert.equal((await jmapGet(proxied, "http://mail.example.com/jmap/session")).status, 200, "a verified secret is not throttled");
});

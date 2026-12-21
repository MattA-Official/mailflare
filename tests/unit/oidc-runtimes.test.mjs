import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "vitest";

// Fork: Workers only, so upstream's Vercel environment case is left out.

// Cloudflare Workers has no Node built-ins unless a build asks for them, and Vercel's edge-style
// bundles are as strict: the sign-in code may use only Web APIs (fetch, crypto.subtle, URL, jose).
const files = [
	...readdirSync(new URL("../../server/lib/auth/oidc/", import.meta.url)).map((f) => `server/lib/auth/oidc/${f}`),
	"server/lib/auth/password-policy.ts",
	"server/handlers/api/auth/oidc/start/route.ts",
	"server/handlers/api/auth/oidc/callback/route.ts",
	"server/handlers/api/auth/oidc/complete/route.ts",
	"server/handlers/api/settings/oidc/route.ts",
];

test("the sign-in code uses only Web APIs", () => {
	for (const file of files) {
		const source = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
		assert.doesNotMatch(source, /from "node:|require\(|\bBuffer\b|from "(crypto|fs|path|http|https)"/, file);
		const env = source.match(/process\.env\.\w+/g) ?? [];
		for (const use of env) assert.equal(use, "process.env.NODE_ENV", `${file} reads ${use}; settings must come through env`);
	}
});

test("calls to the provider never follow a redirect", () => {
	const source = readFileSync(new URL("../../server/lib/auth/oidc/protocol.ts", import.meta.url), "utf8");
	assert.doesNotMatch(source, /redirect: "follow"/);
	assert.equal((source.match(/redirect: "manual"/g) ?? []).length, 2);
});

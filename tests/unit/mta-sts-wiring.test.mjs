import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "vitest";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (file) => readFileSync(join(root, file), "utf8");

test("the Worker applies the mta-sts host guard first in fetch, before the realtime route and the app", () => {
	const source = read("server/worker.ts");
	const fetch = source.slice(source.indexOf("async fetch("), source.indexOf("async email("));
	const guard = fetch.indexOf("guardMtaStsHost(");
	assert.ok(guard > 0, "fetch calls guardMtaStsHost");
	assert.ok(guard < fetch.indexOf("withD1ReadSession("), "before any database session is opened");
	assert.ok(guard < fetch.indexOf("/api/realtime"));
	assert.ok(guard < fetch.indexOf("nitroHandler.fetch"));
	assert.match(fetch, /if \(blocked\) return blocked;/);
});

test("the policy route is a GET that delegates to serveMtaStsPolicy and is never cached by Next", () => {
	const source = read("server/handlers/well-known/mta-sts.txt/route.ts");
	assert.match(source, /export async function GET\(request: Request\)/);
	assert.match(source, /serveMtaStsPolicy\(getEnv\(\), request\)/);
	assert.match(source, /export const dynamic = "force-dynamic"/);
});

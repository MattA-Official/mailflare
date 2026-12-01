import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "vitest";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (file) => readFileSync(join(root, file), "utf8");

test("the deliverability job is a daily job, not a frequent one", () => {
	const source = read("server/lib/scheduled/jobs.ts");
	assert.ok(source.indexOf("runDeliverabilityDaily(env, now)") > source.indexOf("export function dailyJobs"));
});

test("the Worker runs the daily jobs only on the 02:00 UTC cron", () => {
	const line = read("server/worker.ts").split("\n").find((entry) => entry.includes("dailyJobs(env, now)"));
	assert.ok(line, "server/worker.ts calls dailyJobs");
	assert.match(line, /controller\.cron === "0 2 \* \* \*"/);
});

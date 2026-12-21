// (fork) Upstream's drive-refresh test renders the React screens. The Vue screens share this tracker,
// so the stale-read rule it guards is tested here directly.
import assert from "node:assert/strict";
import { test } from "vitest";
import { createDriveReadTracker } from "../../packages/plugin-app-drive/app/utils/drive/drive-reads.ts";

test("an older folder tree or listing cannot land after a newer read", () => {
	const reads = createDriveReadTracker();
	const older = reads.start();
	const newer = reads.start();
	assert.equal(older(), false);
	assert.equal(newer(), true);
});

test("a mutation supersedes a read in flight, so a pre-rename name or a deleted item cannot come back", () => {
	const reads = createDriveReadTracker();
	const current = reads.start();
	reads.invalidate();
	assert.equal(current(), false);
	assert.equal(reads.start()(), true);
});

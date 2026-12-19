import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
// Physical direction classes break right-to-left layouts (Arabic, Persian, Urdu); use start/end utilities.
const PHYSICAL = /(?:^|[\s"'`:])(?:-?(?:ml|mr|pl|pr|left|right)-[\d\[]|text-(?:left|right)|float-(?:left|right)|rounded-(?:l|r|tl|tr|bl|br)(?:-|\b)|border-(?:l|r)(?:-|\b))/;

test("the Promotions and Subscriptions components use logical start/end classes", () => {
	// Fork: the Subscriptions page and the move toast are not ported yet (docs/PORTING.md, UI backlog).
	for (const path of [
		"app/components/settings/mail/PromotionsSettings.vue",
		"packages/plugin-app-email/app/pages/promotions.vue",
		"packages/plugin-app-email/app/pages/promotions/index.vue",
	]) assert.doesNotMatch(read(path), PHYSICAL, path);
});

test("the Promotion chip in the message list uses a logical margin", () => {
	const chip = read("packages/plugin-app-email/app/components/messages/ListRow.vue").split("\n").find((line) => line.includes("t('promotions.chip')"));
	assert.ok(chip);
	assert.doesNotMatch(chip, PHYSICAL);
});

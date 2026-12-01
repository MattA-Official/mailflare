import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "vitest";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (file) => readFileSync(join(root, file), "utf8");

test("every path that creates a mailbox or alias refuses the reserved report local part", () => {
	for (const file of ["server/handlers/api/mailboxes/route.ts", "server/handlers/api/v1/mailboxes/utils.ts", "server/handlers/api/mailboxes/[id]/aliases/route.ts", "server/handlers/api/accounts/create.ts", "server/handlers/api/mailboxes/utils.ts"]) {
		assert.match(read(file), /isReportAddressReserved\(/, file);
	}
});

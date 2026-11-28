import assert from "node:assert/strict";
import { afterAll as after, beforeAll as before, test } from "vitest";
import { importAppModule, installDom, installVueAutoImports } from "./helpers/app-module.mjs";

// Upstream bundled the React mailbox provider's utils; here the composable's module is bundled with the
// Nuxt auto-imports it uses provided on globalThis.
let fetchMailboxOptions, clearMailboxesCache, isAddressBookOwner, teardown;
before(async () => {
	const { cleanup } = await installDom();
	const vue = await import("vue");
	const removeAutoImports = installVueAutoImports(vue);
	Object.assign(globalThis, {
		AUTH_SESSION_CHANGED_EVENT: "test-auth-changed",
		getClientSessionToken: () => "t",
		authFetch: (...args) => globalThis.__mailboxTestFetch(...args),
	});
	({ fetchMailboxOptions, clearMailboxesCache } = await importAppModule({ entry: "app/composables/useSelectedMailbox.ts", name: "mailbox-owner" }));
	({ isAddressBookOwner } = await importAppModule({ entry: "app/utils/settings/mail/takeout-contacts-card.ts", name: "mailbox-owner-takeout" }));
	teardown = () => {
		removeAutoImports();
		for (const name of ["AUTH_SESSION_CHANGED_EVENT", "getClientSessionToken", "authFetch", "__mailboxTestFetch"]) delete globalThis[name];
		cleanup();
	};
});
after(() => teardown?.());

const listing = (mailboxes) => { globalThis.__mailboxTestFetch = async () => Response.json({ mailboxes }); clearMailboxesCache(); };
const row = (id, userId, extra = {}) => ({ id, userId, domainId: "d", localPart: id, hostname: "x.test", type: "personal", permission: "full_access", ...extra });

test("the mailbox options keep who owns each mailbox", async () => {
	listing([row("mine", "u1"), row("shared", "u2", { type: "shared", permission: "send_as" })]);
	const options = await fetchMailboxOptions(true);
	assert.deepEqual(options.map((option) => option.userId), ["u1", "u2"]);
});

test("a delegate of a shared mailbox is not the address book owner, the owner is", async () => {
	listing([row("mine", "u1"), row("shared", "u2", { type: "shared" })]);
	const [mine, shared] = await fetchMailboxOptions(true);
	assert.equal(isAddressBookOwner(shared, "u1"), false);
	assert.equal(isAddressBookOwner(mine, "u1"), true);
});

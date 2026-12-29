import { and, eq, isNull, ne } from "drizzle-orm";
import type { getDb } from "@mailflare/plugin-sdk/host/db";
import { domains, mailboxes, users } from "@mailflare/plugin-sdk/host/db/schema";
import type { SessionUser } from "@mailflare/plugin-sdk/host/lib/auth/types";
import { canManageSharedInbox } from "@mailflare/plugin-sdk/host/lib/groups/permissions";
import { getMailboxAccessLevel } from "@mailflare/plugin-sdk/host/lib/mailboxes/access";
import { isPersonCondition } from "@mailflare/plugin-sdk/host/lib/accounts/kind";

export { requireSharingUser } from "@mailflare/plugin-sdk/host/lib/mailboxes/sharing";

type Db = ReturnType<typeof getDb>;
type Actor = Pick<SessionUser, "id" | "role" | "isPrimaryAdmin" | "canManageUsers" | "canManageMailboxes">;

/**
 * A shared inbox the admin may manage access to. Upstream allowed only its owner; the fork lets the
 * primary admin and admins trusted with mailboxes or accounts do it too (see canManageSharedInbox).
 */
export async function getSharedMailboxForAdmin(db: Db, mailboxId: string, admin: Actor) {
	const [mailbox] = await db
		.select({ id: mailboxes.id, userId: mailboxes.userId, type: mailboxes.type, localPart: mailboxes.localPart, hostname: domains.hostname })
		.from(mailboxes)
		.innerJoin(domains, eq(mailboxes.domainId, domains.id))
		.where(and(eq(mailboxes.id, mailboxId), eq(mailboxes.type, "shared")))
		.limit(1);
	return mailbox && canManageSharedInbox(admin, mailbox) ? mailbox : null;
}

/**
 * Fork-only. A shared inbox whose access the user may manage: as an admin who manages shared inboxes, or
 * as anyone with full access to it, directly or through a group (standalone shared inboxes, phase 3).
 */
export async function getSharedMailboxForManager(db: Db, mailboxId: string, user: Actor) {
	const [mailbox] = await db
		.select({ id: mailboxes.id, userId: mailboxes.userId, type: mailboxes.type, localPart: mailboxes.localPart, hostname: domains.hostname })
		.from(mailboxes)
		.innerJoin(domains, eq(mailboxes.domainId, domains.id))
		.where(and(eq(mailboxes.id, mailboxId), eq(mailboxes.type, "shared"), eq(mailboxes.disabled, false)))
		.limit(1);
	if (!mailbox) return null;
	if (canManageSharedInbox(user, mailbox)) return mailbox;
	return (await getMailboxAccessLevel(db, user, mailboxId))?.canManage ? mailbox : null;
}

/** Fork-only. Whether the user may manage who has a shared inbox; see getSharedMailboxForManager. */
export async function canManageSharedInboxAccess(db: Db, user: Actor, mailbox: { id: string; userId: string; type: string }): Promise<boolean> {
	if (mailbox.type !== "shared") return false;
	return !!(await getSharedMailboxForManager(db, mailbox.id, user));
}

/**
 * Accounts a shared inbox can be given to: every enabled account except the inbox's owner, who already
 * has it. Upstream offered only accounts the acting admin had created, which left the list empty for
 * accounts made at setup or by another admin.
 */
export function shareableAccountsCondition(ownerUserId: string) {
	return and(eq(users.disabled, false), isNull(users.deletedAt), isPersonCondition(), ne(users.id, ownerUserId));
}

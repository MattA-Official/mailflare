import { and, eq, inArray } from "drizzle-orm";
import type { AppDatabase } from "#db";
import { domains, groupMembers, mailboxAccess, mailboxGroupAccess, mailboxes, messages, users } from "#db/schema";
import { getAccountStatus } from "#lib/accounts/deletion-utils";
import { effectiveGroupIds, mailboxReachedGroupIds } from "#lib/groups/hierarchy";
import type { SessionUser } from "#lib/auth/types";
import type { MailboxAccessLevel, MailboxPermission } from "./types";
import { inboxPrincipalId } from "./principals";
import { autoReplyWindowColumns, mailboxRowColumns } from "./auto-reply-window";

const permissionRank: Record<MailboxPermission, number> = {
	read_only: 1,
	send_on_behalf: 2,
	send_as: 3,
	full_access: 4,
};

export function hasMailboxPermission(permission: MailboxPermission, required: MailboxPermission): boolean {
	return permissionRank[permission] >= permissionRank[required];
}

export async function getMailboxAccessLevel(
	db: AppDatabase,
	user: Pick<SessionUser, "id" | "role">,
	mailboxId: string,
): Promise<MailboxAccessLevel | null> {
	const [mailbox] = await db.select().from(mailboxes).where(eq(mailboxes.id, mailboxId)).limit(1);
	return mailbox ? resolveMailboxAccess(db, user, mailbox) : null;
}

/** A message and the user's access to its mailbox, read in one query. Null when there is no access. */
export async function getMessageWithAccess(
	db: AppDatabase,
	user: Pick<SessionUser, "id" | "role">,
	messageId: string,
) {
	const [row] = await db
		// (fork) The mailbox columns from a pending migration are selected so a missing one cannot fail the join.
		.select({ message: messages, mailbox: mailboxRowColumns() })
		.from(messages)
		.innerJoin(mailboxes, eq(mailboxes.id, messages.mailboxId))
		.where(eq(messages.id, messageId))
		.limit(1);
	if (!row) return null;
	const access = await resolveMailboxAccess(db, user, row.mailbox);
	return access ? { message: row.message, access } : null;
}

async function resolveMailboxAccess(
	db: AppDatabase,
	user: Pick<SessionUser, "id" | "role">,
	mailbox: MailboxAccessLevel["mailbox"],
): Promise<MailboxAccessLevel | null> {
	if (mailbox.disabled) return null;

	const isOwner = mailbox.userId === user.id;
	if (isOwner) return buildAccess(mailbox, "full_access", true);
	if (mailbox.type !== "shared") return null;

	const [directGrants, groupGrants] = await Promise.all([
		db
			.select({ permission: mailboxAccess.permission })
			.from(mailboxAccess)
			.where(and(eq(mailboxAccess.mailboxId, mailbox.id), eq(mailboxAccess.userId, user.id)))
			.limit(1),
		// Fork-only: grants to any group the user belongs to, or to a group above one of theirs.
		db
			.select({ permission: mailboxGroupAccess.permission })
			.from(mailboxGroupAccess)
			.where(and(eq(mailboxGroupAccess.mailboxId, mailbox.id), inArray(mailboxGroupAccess.groupId, effectiveGroupIds(user.id)))),
	]);
	const permission = highestPermission([...directGrants, ...groupGrants].map((grant) => grant.permission));
	if (permission) return buildAccess(mailbox, permission, false);

	return null;
}

/** The highest of several permission levels, or null when there are none. */
export function highestPermission(permissions: MailboxPermission[]): MailboxPermission | null {
	let highest: MailboxPermission | null = null;
	for (const permission of permissions) {
		if (!highest || permissionRank[permission] > permissionRank[highest]) highest = permission;
	}
	return highest;
}

/**
 * Enabled users who may send for the mailbox: its owner plus, on a shared mailbox, anyone granted send_on_behalf or more.
 * (fork) Grants through groups count, and a standalone shared inbox's hidden owner account is never listed.
 */
export async function listMailboxSenders(db: AppDatabase, mailbox: Pick<MailboxAccessLevel["mailbox"], "id" | "userId" | "type">) {
	const ids = new Set([mailbox.userId]);
	if (mailbox.type === "shared") for (const userId of await listSharedMailboxUserIds(db, mailbox.id)) ids.add(userId);
	const all = [...ids];
	const senders: { id: string; name: string; email: string }[] = [];
	// D1 allows at most 100 bound parameters per statement.
	for (let index = 0; index < all.length; index += 90) {
		const rows = await db.select({ id: users.id, name: users.name, email: users.email, disabled: users.disabled }).from(users).where(inArray(users.id, all.slice(index, index + 90)));
		for (const { id, name, email, disabled } of rows) {
			if (disabled || id === inboxPrincipalId(mailbox.id)) continue;
			if (id === mailbox.userId || (await getMailboxAccessLevel(db, { id, role: "user" }, mailbox.id))?.canSendOnBehalf) senders.push({ id, name, email });
		}
	}
	return senders;
}

export async function listAccessibleMailboxes(db: AppDatabase, user: Pick<SessionUser, "id" | "email" | "role">) {
	const ownedQuery = db
		.select({
			id: mailboxes.id,
			userId: mailboxes.userId,
			domainId: mailboxes.domainId,
		localPart: mailboxes.localPart,
		displayName: mailboxes.displayName,
		signature: mailboxes.signature,
		autoReplyEnabled: mailboxes.autoReplyEnabled,
		autoReplySubject: mailboxes.autoReplySubject,
		autoReplyBody: mailboxes.autoReplyBody,
		...autoReplyWindowColumns(),
		useAllDomains: mailboxes.useAllDomains,
			avatarKey: mailboxes.avatarKey,
			type: mailboxes.type,
			disabled: mailboxes.disabled,
			createdAt: mailboxes.createdAt,
			hostname: domains.hostname,
			ownerLastSignInAt: users.lastSignInAt,
			ownerDisabled: users.disabled,
			ownerDeletedAt: users.deletedAt,
		})
		.from(mailboxes)
		.innerJoin(domains, eq(mailboxes.domainId, domains.id))
		.leftJoin(users, eq(mailboxes.userId, users.id))
		.where(and(eq(mailboxes.userId, user.id), eq(mailboxes.disabled, false)));
	const ownedRows = await ownedQuery;
	const owned = ownedRows
		.map((row) => {
			const { avatarKey, ownerLastSignInAt, ownerDisabled, ownerDeletedAt, ...mailbox } = row;
			return {
				...mailbox,
				hasAvatar: !!avatarKey,
				status: row.type === "shared" ? "active" as const : getAccountStatus({ disabled: !!ownerDisabled, deletedAt: ownerDeletedAt }),
				lastSignInAt: row.type === "shared" ? null : ownerLastSignInAt ?? null,
				permission: "full_access" as MailboxPermission,
				isPrimary: `${row.localPart}@${row.hostname}` === user.email,
			};
		});

	const sharedRows = await db
		.select({
			id: mailboxes.id,
			userId: mailboxes.userId,
			domainId: mailboxes.domainId,
		localPart: mailboxes.localPart,
		displayName: mailboxes.displayName,
		signature: mailboxes.signature,
		autoReplyEnabled: mailboxes.autoReplyEnabled,
		autoReplySubject: mailboxes.autoReplySubject,
		autoReplyBody: mailboxes.autoReplyBody,
		...autoReplyWindowColumns(),
		useAllDomains: mailboxes.useAllDomains,
			avatarKey: mailboxes.avatarKey,
			type: mailboxes.type,
			disabled: mailboxes.disabled,
			createdAt: mailboxes.createdAt,
			hostname: domains.hostname,
			permission: mailboxAccess.permission,
		})
		.from(mailboxAccess)
		.innerJoin(mailboxes, eq(mailboxAccess.mailboxId, mailboxes.id))
		.innerJoin(domains, eq(mailboxes.domainId, domains.id))
		.where(
			and(
				eq(mailboxAccess.userId, user.id),
				eq(mailboxes.type, "shared"),
				eq(mailboxes.disabled, false),
			),
		);
	// Fork-only: shared inboxes reached through a group. The same columns as above, joined through membership.
	const groupRows = await db
		.select({
			id: mailboxes.id,
			userId: mailboxes.userId,
			domainId: mailboxes.domainId,
			localPart: mailboxes.localPart,
			displayName: mailboxes.displayName,
			signature: mailboxes.signature,
			autoReplyEnabled: mailboxes.autoReplyEnabled,
			autoReplySubject: mailboxes.autoReplySubject,
			autoReplyBody: mailboxes.autoReplyBody,
			...autoReplyWindowColumns(),
			useAllDomains: mailboxes.useAllDomains,
			avatarKey: mailboxes.avatarKey,
			type: mailboxes.type,
			disabled: mailboxes.disabled,
			createdAt: mailboxes.createdAt,
			hostname: domains.hostname,
			permission: mailboxGroupAccess.permission,
		})
		.from(mailboxGroupAccess)
		.innerJoin(mailboxes, eq(mailboxGroupAccess.mailboxId, mailboxes.id))
		.innerJoin(domains, eq(mailboxes.domainId, domains.id))
		.where(
			and(
				inArray(mailboxGroupAccess.groupId, effectiveGroupIds(user.id)),
				eq(mailboxes.type, "shared"),
				eq(mailboxes.disabled, false),
			),
		);

	// One row per mailbox: an owned mailbox wins, otherwise the highest grant.
	const ownedIds = new Set(owned.map((mailbox) => mailbox.id));
	const sharedById = new Map<string, (typeof sharedRows)[number]>();
	for (const row of [...sharedRows, ...groupRows]) {
		if (ownedIds.has(row.id)) continue;
		const existing = sharedById.get(row.id);
		if (!existing || permissionRank[row.permission] > permissionRank[existing.permission]) sharedById.set(row.id, row);
	}
	const shared = [...sharedById.values()].map((row) => {
		const { avatarKey, ...mailbox } = row;
		return {
			...mailbox,
			hasAvatar: !!avatarKey,
			status: "active" as const,
			lastSignInAt: null,
			isPrimary: false,
		};
	});

	return [...owned, ...shared];
}

/**
 * Fork-only. Everyone given a shared inbox, directly or through a group or a group beneath it. Owners are not included; a
 * personal mailbox has nobody.
 */
export async function listSharedMailboxUserIds(db: AppDatabase, mailboxId: string): Promise<string[]> {
	const [direct, viaGroups] = await Promise.all([
		db.select({ userId: mailboxAccess.userId }).from(mailboxAccess).where(eq(mailboxAccess.mailboxId, mailboxId)),
		db
			.select({ userId: groupMembers.userId })
			.from(groupMembers)
			.where(inArray(groupMembers.groupId, mailboxReachedGroupIds(mailboxId))),
	]);
	return [...new Set([...direct, ...viaGroups].map((row) => row.userId))];
}

export async function listAccessibleMailboxIds(db: AppDatabase, user: Pick<SessionUser, "id" | "email" | "role">) {
	const rows = await listAccessibleMailboxes(db, user);
	return rows.map((row) => row.id);
}

function buildAccess(
	mailbox: MailboxAccessLevel["mailbox"],
	permission: MailboxPermission,
	isOwner: boolean,
): MailboxAccessLevel {
	return {
		mailbox,
		permission,
		isOwner,
		canRead: hasMailboxPermission(permission, "read_only"),
		canSendAs: hasMailboxPermission(permission, "send_as"),
		canSendOnBehalf: hasMailboxPermission(permission, "send_on_behalf"),
		canManage: hasMailboxPermission(permission, "full_access"),
	};
}

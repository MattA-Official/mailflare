// Fork-only: groups that manage a shared inbox. POST makes a group a manager (and gives it full access);
// DELETE stops it managing, leaving its grant. See #lib/groups/managers.
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@mailflare/plugin-sdk/host/db";
import { groups } from "@mailflare/plugin-sdk/host/db/schema";
import { addMailboxManager, removeMailboxManager } from "@mailflare/plugin-sdk/host/lib/groups/managers";
import { createAuditLog } from "@mailflare/plugin-sdk/host/lib/mailboxes/audit";
import { mailboxManagerSchema } from "@mailflare/plugin-sdk/host/lib/validators";
import { getSharedMailboxForManager, requireSharingUser } from "../access/utils";
import type { MailboxManagersRouteParams } from "./types";
import { appGate } from "@mailflare/plugin-sdk/host/lib/apps/gate";

async function postHandler(request: Request, { params }: MailboxManagersRouteParams) {
	const access = await requireSharingUser(request);
	if (access.error) return access.error;
	const parsed = mailboxManagerSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Choose a valid group" }, { status: 400 });
	const { id } = await params;
	const db = getDb(access.env);
	const mailbox = await getSharedMailboxForManager(db, id, access.user!);
	if (!mailbox) return NextResponse.json({ error: "Shared inbox not found" }, { status: 404 });
	const [group] = await db.select({ id: groups.id, name: groups.name }).from(groups).where(eq(groups.id, parsed.data.groupId)).limit(1);
	if (!group) return NextResponse.json({ error: "Group not found" }, { status: 404 });

	await addMailboxManager(db, id, group.id, access.user!.id);
	await createAuditLog(access.env, {
		actorUserId: access.user!.id,
		mailboxId: id,
		action: "mailbox.manager_added",
		metadata: { groupId: group.id, groupName: group.name },
	});
	return NextResponse.json({ ok: true });
}

async function deleteHandler(request: Request, { params }: MailboxManagersRouteParams) {
	const access = await requireSharingUser(request);
	if (access.error) return access.error;
	const { id } = await params;
	const groupId = new URL(request.url).searchParams.get("groupId");
	if (!groupId) return NextResponse.json({ error: "Group is required" }, { status: 400 });
	const db = getDb(access.env);
	const mailbox = await getSharedMailboxForManager(db, id, access.user!);
	if (!mailbox) return NextResponse.json({ error: "Shared inbox not found" }, { status: 404 });
	if (await removeMailboxManager(db, id, groupId)) {
		await createAuditLog(access.env, { actorUserId: access.user!.id, mailboxId: id, action: "mailbox.manager_removed", metadata: { groupId } });
	}
	return NextResponse.json({ ok: true });
}

export const POST = appGate("app-email", postHandler);
export const DELETE = appGate("app-email", deleteHandler);

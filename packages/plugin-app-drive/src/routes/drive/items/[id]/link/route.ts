import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { driveItems } from "@mailflare/plugin-sdk/host/db/schema";
import { newId } from "@mailflare/plugin-sdk/host/lib/ids";
import { authorizeDrive } from "../../../../../system/lib/drive/auth";
import { getDriveItem, getDriveRole } from "@mailflare/plugin-sdk/host/lib/drive/access";
import type { DriveItemParams } from "../types";
import { appGate } from "@mailflare/plugin-sdk/host/lib/apps/gate";
import { recordActivity } from "@mailflare/plugin-sdk/host/lib/activity/record";

/** Turns the "anyone with the link can view" URL on or off. Turning it off invalidates the old token. */
async function postHandler(request: Request, { params }: DriveItemParams) {
	const { id } = await params;
	const auth = await authorizeDrive(request, true);
	if (auth.error) return auth.error;
	const item = await getDriveItem(auth.db, id);
	// Fork: the owner, or a manager of the shared drive the item is in.
	if (!item || item.trashedAt || (await getDriveRole(auth.db, auth.user.id, item)) !== "owner") return NextResponse.json({ error: "Not found" }, { status: 404 });
	const body = await request.json().catch(() => ({})) as { enabled?: unknown };
	const linkToken = body.enabled ? item.linkToken ?? `${newId()}${newId()}`.replace(/[^A-Za-z0-9]/g, "").slice(0, 32) : null;
	await auth.db.update(driveItems).set({ linkToken }).where(eq(driveItems.id, id));
	// Only a change is logged, and never the link itself.
	if (!linkToken !== !item.linkToken) await recordActivity(auth.env, { type: linkToken ? "drive.link_created" : "drive.link_removed", actorUserId: auth.user.id, metadata: { fileName: item.name, itemId: id }, request });
	return NextResponse.json({ linkToken });
}

export const POST = appGate("app-drive", postHandler);

import { NextResponse } from "#lib/http/next-compat";
import { getDb } from "#db";
import { createUserAccountSchema } from "#lib/validators";
import { canManageUsers, isPrimaryAdmin } from "#lib/auth/admin";
import { deleteAccounts } from "#lib/accounts/deletion";
import { getOidcConfig } from "#lib/auth/oidc/config";
import { isPasswordLoginEnabled } from "#lib/auth/password-policy";
import { domains } from "#db/schema";
import { createAccountResponse } from "./create";
import { accountListItemFromUser, countUsedAccountSeats, listAccountsForAdmin, requireTeamAdmin, withoutAccountContacts } from "./utils";
import { hasValidSessionMutationOrigin } from "#lib/auth/origin";

export async function GET(request: Request) {
	const access = await requireTeamAdmin(request);
	if (access.error) return access.error;
	const db = getDb(access.env);
	const includeContacts = canManageUsers(access.user!);
	const rows = await listAccountsForAdmin(db);
	const seatsUsed = await countUsedAccountSeats(access.env);
	// Fork-only: the domains each account owns, so the delete dialog can say they must be handed over.
	const owned = new Map<string, string[]>();
	for (const domain of await db.select({ userId: domains.userId, hostname: domains.hostname }).from(domains)) {
		owned.set(domain.userId, [...(owned.get(domain.userId) ?? []), domain.hostname].sort());
	}
	return NextResponse.json({
		accounts: rows.map((row) => {
			const item = { ...accountListItemFromUser(row), ownedDomains: owned.get(row.id) ?? [] };
			return includeContacts ? item : withoutAccountContacts(item);
		}),
		// Seats are unlimited; the shape is kept for the accounts page and API clients.
		seats: { limit: null, used: seatsUsed },
		// Password sign-in is off and single sign-on is on: new accounts start with a setup link, not a password.
		ssoSetup: !!getOidcConfig(access.env) && !isPasswordLoginEnabled(access.env),
	});
}

export async function POST(request: Request) {
	const access = await requireTeamAdmin(request);
	if (access.error) return access.error;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const parsed = createUserAccountSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) {
		return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
	}
	const actor = access.user!;
	if (!canManageUsers(actor)) {
		return NextResponse.json({ error: "You do not have permission to manage users" }, { status: 403 });
	}
	if (parsed.data.role === "admin" && !isPrimaryAdmin(actor)) {
		return NextResponse.json({ error: "Only the primary admin can create admin accounts" }, { status: 403 });
	}
	return createAccountResponse(access.env, actor, parsed.data, request.url);
}

export async function DELETE(request: Request) {
	const access = await requireTeamAdmin(request);
	if (access.error) return access.error;
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const body = (await request.json().catch(() => null)) as { ids?: unknown; transferToId?: unknown } | null;
	const ids = Array.isArray(body?.ids) ? body.ids.filter((id): id is string => typeof id === "string" && !!id) : [];
	const transferToId = typeof body?.transferToId === "string" ? body.transferToId : null;
	const result = await deleteAccounts(access.env, access.user!, { ids, transferToId });
	if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
	return NextResponse.json({ ok: true, deleted: result.deleted });
}

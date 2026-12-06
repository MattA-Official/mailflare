import { isDomainPendingDeletion } from "#lib/domains/deletion";
import { NextResponse } from "#lib/http/next-compat";
import { isReportAddressReserved } from "#lib/deliverability/report-address";
import { and, eq } from "drizzle-orm";
import { getEnv } from "#lib/cloudflare";
import { getDb } from "#db";
import { domains, mailboxAliases, mailboxes, users } from "#db/schema";
import { requireUser } from "#lib/auth/cookies";
import { canManageUserAccount } from "#lib/auth/admin";
import { newId } from "#lib/ids";
import { mailboxSchema } from "#lib/validators";
import { ensureMailboxDomainRouting, getMailboxDomainAddresses } from "#lib/mailboxes/domain-addresses";
import { normalizeRecipientLocalPart } from "#lib/email/recipient-address";
import { tracksAccountIdentity } from "#lib/profile/identity-utils";
import { createInboxPrincipal, discardInboxPrincipal, grantCreatorFullAccess, inboxPrincipalId } from "#lib/mailboxes/principals";
import { ensurePersonalMailbox } from "./utils";

export async function GET(request: Request) {
	const env = getEnv();
	const user = await requireUser(env, request);
	const db = getDb(env);
	const rows = await ensurePersonalMailbox(env, db, user);
	const view = new URL(request.url).searchParams.get("view");
	const options = rows.map((mailbox) => ({
		...mailbox,
		...(mailbox.userId === user.id && tracksAccountIdentity(mailbox, user.email)
			? { displayName: user.name, hasAvatar: !!user.avatarKey }
			: {}),
	}));
	if (view === "selection") return NextResponse.json({ mailboxes: options });

	const senderOptions = Promise.all(rows.map(async (mailbox) => ({
		id: mailbox.id,
		senderAddresses: await getMailboxDomainAddresses(db, mailbox),
	})));
	if (view === "senders") return NextResponse.json({ mailboxes: await senderOptions });

	const senders = await senderOptions;
	return NextResponse.json({
		mailboxes: options.map((mailbox, index) => ({ ...mailbox, senderAddresses: senders[index].senderAddresses })),
		canCreateShared: user.role === "admin",
	});
}

export async function POST(request: Request) {
	const env = getEnv();
	const user = await requireUser(env, request);
	const parsed = mailboxSchema.safeParse(await request.json());
	if (!parsed.success) {
		return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
	}

	const db = getDb(env);
	const mailboxType = parsed.data.type ?? "personal";
	if (mailboxType === "shared") {
		if (user.role !== "admin") {
			return NextResponse.json({ error: "Only admins can create shared inboxes" }, { status: 403 });
		}
	}
	// Fork-only: a shared inbox is held by its own hidden account, not by the admin creating it.
	const id = newId("mbx");
	const ownerUserId = mailboxType === "shared" ? inboxPrincipalId(id) : parsed.data.ownerUserId ?? user.id;
	if (mailboxType !== "shared" && ownerUserId !== user.id) {
		if (user.role !== "admin") {
			return NextResponse.json({ error: "Forbidden" }, { status: 403 });
		}
		const [owner] = await db
			.select({ id: users.id, role: users.role, isPrimaryAdmin: users.isPrimaryAdmin })
			.from(users)
			.where(and(eq(users.id, ownerUserId), eq(users.createdByUserId, user.id)))
			.limit(1);
		if (!owner || !canManageUserAccount(user, owner)) return NextResponse.json({ error: "Account not found" }, { status: 404 });
	}
	const [domain] = await db
		.select()
		.from(domains)
		.where(eq(domains.id, parsed.data.domainId))
		.limit(1);
	const canUseDomain = domain && (
		domain.userId === user.id ||
		(user.canManageMailboxes && !!user.createdByUserId && domain.userId === user.createdByUserId)
	);
	if (!canUseDomain) {
		return NextResponse.json({ error: "Domain not found" }, { status: 404 });
	}

	const localPart = parsed.data.localPart.toLowerCase();
	if (await isReportAddressReserved(env, domain.id, localPart)) return NextResponse.json({ error: "This address is reserved for DMARC reports" }, { status: 409 });
	// Inbound routing resolves normalized local parts, so a mailbox that only
	// differs by dots or a +tag would shadow the existing address either way.
	const [domainMailboxes, domainAliases] = await Promise.all([
		db.select({ localPart: mailboxes.localPart }).from(mailboxes).where(eq(mailboxes.domainId, domain.id)),
		db.select({ localPart: mailboxAliases.localPart }).from(mailboxAliases).where(eq(mailboxAliases.domainId, domain.id)),
	]);
	const normalized = normalizeRecipientLocalPart(localPart);
	if (domainMailboxes.some((row) => normalizeRecipientLocalPart(row.localPart) === normalized)) {
		return NextResponse.json({ error: "Mailbox already exists" }, { status: 409 });
	}
	if (domainAliases.some((row) => normalizeRecipientLocalPart(row.localPart) === normalized)) {
		return NextResponse.json({ error: "An alias already uses this address" }, { status: 409 });
	}

	if (await isDomainPendingDeletion(env, domain.id)) {
		return NextResponse.json({ error: "This domain is scheduled for removal" }, { status: 409 });
	}

	if (mailboxType === "shared") {
		await createInboxPrincipal(db, { mailboxId: id, name: parsed.data.displayName || localPart, settingsFrom: user });
	}
	await db.insert(mailboxes).values({
		id,
		userId: ownerUserId,
		domainId: parsed.data.domainId,
		localPart,
		displayName: parsed.data.displayName,
		type: mailboxType,
	});
	try {
		await ensureMailboxDomainRouting(env, db, { id, domainId: domain.id, localPart, useAllDomains: true });
	} catch (err) {
		await db.delete(mailboxes).where(eq(mailboxes.id, id));
		if (mailboxType === "shared") await discardInboxPrincipal(db, id);
		const message = err instanceof Error ? err.message : "Failed to create Cloudflare routing rule";
		return NextResponse.json({ error: message }, { status: 502 });
	}

	if (mailboxType === "shared") await grantCreatorFullAccess(db, id, user.id);
	const address = `${localPart}@${domain.hostname}`;

	// The primary mailbox shows the account's name, so a name given for it belongs to the account.
	const displayName = parsed.data.displayName?.trim();
	if (displayName && ownerUserId === user.id && address === user.email) {
		await db.update(users).set({ name: displayName }).where(eq(users.id, user.id));
	}

	return NextResponse.json({
		id,
		address,
		type: mailboxType,
	});
}

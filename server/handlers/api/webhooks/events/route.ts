import { NextResponse } from "#lib/http/next-compat";
import { and, desc, eq, gte } from "drizzle-orm";
import { getEnv } from "#lib/cloudflare";
import { getDb } from "#db";
import { webhookDeliveries, webhooks } from "#db/schema";
import { requireSessionUser } from "#lib/api/auth";
import { isPrimaryAdmin } from "#lib/auth/admin";

const DAYS = 14;
const MAX_POINTS = 10_000;
const RECENT = 8;

/** Delivery activity across all of the caller's webhooks: points for the graph and the newest events. */
export async function GET(request: Request) {
	const env = getEnv();
	const auth = await requireSessionUser(env, request);
	if (auth.error) return auth.error;
	const user = auth.user;
	if (!isPrimaryAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	const db = getDb(env);
	const since = new Date(Date.now() - DAYS * 24 * 60 * 60 * 1000);

	const points = await db
		.select({ status: webhookDeliveries.status, createdAt: webhookDeliveries.createdAt })
		.from(webhookDeliveries)
		.innerJoin(webhooks, eq(webhooks.id, webhookDeliveries.webhookId))
		.where(and(eq(webhooks.userId, user.id), gte(webhookDeliveries.createdAt, since)))
		.orderBy(desc(webhookDeliveries.createdAt))
		.limit(MAX_POINTS);

	const recent = await db
		.select({
			id: webhookDeliveries.id,
			status: webhookDeliveries.status,
			eventType: webhookDeliveries.eventType,
			target: webhooks.url,
			createdAt: webhookDeliveries.createdAt,
		})
		.from(webhookDeliveries)
		.innerJoin(webhooks, eq(webhooks.id, webhookDeliveries.webhookId))
		.where(eq(webhooks.userId, user.id))
		.orderBy(desc(webhookDeliveries.createdAt))
		.limit(RECENT);

	return NextResponse.json({ days: DAYS, points, recent });
}

import { recordAccessDenied } from "#lib/activity/record";
import { requireSessionUser } from "#lib/api/auth";
import { isPrimaryAdmin } from "#lib/auth/admin";
import { getEnv } from "#lib/cloudflare";
import { getSystemOverview } from "#lib/system/overview";

/**
 * The check page: status, versions and compatibility of the system, every app and every plugin. (fork) Upstream's
 * POST, which looks up newer versions on GitHub, is not ported: Workers Builds deploys what is committed.
 */
export async function GET(request: Request) {
	const env = getEnv();
	const auth = await requireSessionUser(env, request);
	if (auth.error) return auth.error;
	if (!isPrimaryAdmin(auth.user)) {
		await recordAccessDenied(env, auth.user.id, "system", request);
		return Response.json({ error: "Only the primary administrator can see the system page" }, { status: 403 });
	}
	return Response.json(await getSystemOverview(env), { headers: { "Cache-Control": "no-store" } });
}

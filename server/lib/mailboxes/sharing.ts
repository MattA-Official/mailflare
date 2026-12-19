import { NextResponse } from "#lib/http/next-compat";
import { requireUser } from "#lib/auth/cookies";
import { getEnv } from "#lib/cloudflare";

/**
 * Fork-only. Signed in; a shared-inbox route then checks the inbox itself. Used by the Shared inboxes admin routes and
 * by Email's mailbox access routes (packages/plugin-app-email), so it lives in the system.
 */
export async function requireSharingUser(request: Request) {
	const env = getEnv();
	try {
		return { env, user: await requireUser(env, request), error: null };
	} catch {
		return { env, user: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
	}
}

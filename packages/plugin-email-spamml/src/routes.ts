import type { PluginContext, PluginRoute } from "@mailflare/plugin-sdk";
import { readCounts } from "./counts";

const MODES = ["observe", "score"];

const overview = async (ctx: PluginContext) => Response.json({ mode: (await ctx.settings?.get())?.mode ?? "observe", days: await readCounts(ctx) });

/** `/api/plugins/email-spamml/settings`, primary admin only: the mode applies to every account. */
export const routes: PluginRoute[] = [
	{
		method: "GET",
		path: "settings",
		permission: "primary",
		handler: (_input, ctx) => overview(ctx),
	},
	{
		method: "PUT",
		path: "settings",
		permission: "primary",
		handler: async ({ request }, ctx) => {
			const body = (await request.json().catch(() => null)) as { mode?: unknown } | null;
			if (typeof body?.mode !== "string" || !MODES.includes(body.mode)) return Response.json({ error: 'mode must be "observe" or "score"' }, { status: 400 });
			await ctx.settings?.set({ mode: body.mode });
			return overview(ctx);
		},
	},
];

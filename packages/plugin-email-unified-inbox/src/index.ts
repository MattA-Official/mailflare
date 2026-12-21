import { definePlugin } from "@mailflare/plugin-sdk";
import { routes } from "./routes";
import { readChoice } from "./choice";

export default definePlugin({
	id: "email-unified-inbox",
	version: "1.0.0",
	mailflare: ">=0.6.0",
	name: "Unified inbox menu",
	capabilities: ["storage"],
	routes,
	hooks: {
		// Switched-off inboxes are left out of every view over all inboxes. Fork: with nothing chosen yet every
		// inbox is in (upstream narrows to the primary inbox), so the combined views are combined from the start.
		"mail:unifiedScope": {
			handler: async ({ userId }, ctx) => {
				const { ids } = await readChoice(ctx, userId);
				return ids ? { mailboxIds: ids } : undefined;
			},
		},
	},
});

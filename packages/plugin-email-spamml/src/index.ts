import { definePlugin } from "@mailflare/plugin-sdk";
import { recordMistake, recordResult } from "./counts";
import { compare, domainKey, learn, readLearned } from "./learned";
import { routes } from "./routes";
import { toSignals, withLearned } from "./signals";

export default definePlugin({
	id: "email-spamml",
	version: "0.2.1",
	mailflare: ">=0.6.6",
	name: "Spam model (SpamML)",
	requires: ["app-email"],
	capabilities: ["messages:content", "settings", "storage"],
	// "score" adds to the spam score; "observe" only counts. Fork: observe is the default, so the model is watched before
	// it changes any score; switch it with PUT /api/plugins/email-spamml/settings {"mode":"score"}.
	settingsSchema: { mode: { type: "string", label: "Mode: observe or score", default: "observe" } },
	routes,
	hooks: {
		"email:spamSignals": {
			timeout: 5000,
			handler: async ({ subject, from, replyTo, text, html, attachments, sender, mailboxId }, ctx) => {
				// Loaded on the first message, not when the server starts.
				const { score, fingerprint } = await import("./model/spam-model.js");
				// The model trusts a From address unless told `false`, so anything short of a passed check must say so.
				const senderVerified = sender?.verified === true && !sender.reported;
				const trustedSenders = senderVerified && sender.known ? [sender.address] : [];
				const result = score({ subject, text, html, fromAddr: from, replyTo, attachments, senderVerified, trustedSenders });
				await recordResult(ctx, result).catch((error) => ctx.log("Could not record the count", error));
				const settings = await ctx.settings?.get();
				if ((settings?.mode ?? "observe") !== "score") return [];
				const signals = toSignals(result);
				if (!mailboxId) return signals;
				try {
					const learned = await readLearned(ctx, mailboxId);
					if (!learned.spam.length && !learned.ham.length) return signals;
					const alike = compare(learned, fingerprint({ subject, text, html }), domainKey(from));
					return withLearned(signals, alike, { verified: senderVerified, known: sender?.known === true });
				} catch (error) {
					ctx.log("Could not use what was learned", error);
					return signals;
				}
			},
		},
		"email:spamFeedback": {
			timeout: 5000,
			handler: async ({ mailboxId, classification, subject, from, text, html, signals }, ctx) => {
				const { fingerprint } = await import("./model/spam-model.js");
				await learn(ctx, mailboxId, classification, { words: fingerprint({ subject, text, html }), domain: domainKey(from) });
				if (classification === "ham" && signals.some((signal) => signal.id === "email-spamml:model_spam")) await recordMistake(ctx);
			},
		},
	},
});

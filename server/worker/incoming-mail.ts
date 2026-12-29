// (fork) What upstream's email-cloudflare connector does with `inbound.adapt`: the fork receives through Cloudflare
// Email Routing only, so the Worker adapts the live message itself.
import type { IncomingMailAdapter } from "@mailflare/plugin-sdk/mail";

export function adaptIncomingMail(message: ForwardableEmailMessage): IncomingMailAdapter {
	return {
		from: message.from,
		to: message.to,
		headers: Object.fromEntries(message.headers),
		rawSize: message.rawSize,
		raw: () => new Response(message.raw).arrayBuffer(),
		reject: (reason) => message.setReject(reason),
		forward: async (destination, headers) => {
			await message.forward(destination, new Headers(headers));
		},
	};
}

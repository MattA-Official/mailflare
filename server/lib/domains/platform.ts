// Fork: this installation only runs on Workers, so the platform is always Cloudflare with the Email binding.
import { hasCloudflareCredentials } from "#lib/cloudflare-api-utils";
import type { DomainPlatform, PlatformMailer } from "#lib/domains/platform-types";

/** What carries the "cloudflare" sending choice: the Workers binding, or off Workers whatever the server mailer uses. */
export function getPlatformMailer(_env: CloudflareEnv): PlatformMailer {
	return "binding";
}

/** Whether the "cloudflare" receiving choice can receive here: Vercel has no mail listener, only the relay Worker. */
export function canPlatformReceiveByDefault(_env: CloudflareEnv): boolean {
	return true;
}

/** What the Domains and setup pages need to know to offer only what this installation can do. */
export function getDomainPlatform(env: CloudflareEnv): DomainPlatform {
	return {
		runtime: "cloudflare",
		managesDns: hasCloudflareCredentials(env),
		mailer: getPlatformMailer(env),
		relay: !!(env as { INBOUND_WEBHOOK_SECRET?: string }).INBOUND_WEBHOOK_SECRET?.trim(),
	};
}

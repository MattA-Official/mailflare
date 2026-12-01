import { readSavedProviderStates } from "#lib/domains/provider-state";
import type { DomainSetupSnapshot } from "#lib/domains/setup-snapshot-types";
import type { DomainRow } from "#lib/domains/types";

/**
 * Read from the database only. Fork: Resend and Amazon SES are not offered, so there is never a Resend key or
 * AWS configuration to report; the fields stay in the shape for the API's sake.
 */
export async function getDomainSetupSnapshot(env: CloudflareEnv, domain: DomainRow, primaryAdmin: boolean): Promise<DomainSetupSnapshot> {
	const states = await readSavedProviderStates(env, domain);
	if (!primaryAdmin) delete states["aws-report"];
	return { states, resendKey: { configured: false, source: null }, aws: null };
}

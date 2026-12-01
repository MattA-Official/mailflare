import { queryDns } from "#lib/dns-query";
import { listMxRecords } from "#lib/cloudflare-dns";
import { isManualZone } from "#lib/domains/provision";
import type { CfDnsRecord } from "#lib/cloudflare-api.types";
import type { DomainRow } from "#lib/domains/types";

/** Thrown when other mail servers' MX records would shadow the one being added. */
export class MxConflictError extends Error {
	readonly code = "MX_CONFLICT";
	constructor(
		readonly records: { content: string; priority: number }[],
		message = "This domain has MX records for another mail service. Replace them to receive mail here.",
	) {
		super(message);
	}
}

export async function listDomainMx(env: CloudflareEnv, domain: DomainRow): Promise<CfDnsRecord[]> {
	if (isManualZone(domain.zoneId)) return [];
	return listMxRecords(env, domain.zoneId, domain.hostname);
}

const same = (left: string, right: string) => left.trim().replace(/\.$/, "").toLowerCase() === right.trim().replace(/\.$/, "").toLowerCase();

async function hasPublicMx(hostname: string, matches: (target: string) => boolean): Promise<boolean | null> {
	try {
		const answers = await queryDns(hostname, "MX");
		return answers.some((answer) => matches(answer.replace(/^\d+\s+/, "")));
	} catch {
		return null;
	}
}

/**
 * Whether public DNS sends this domain's mail to Cloudflare Email Routing; null when it cannot be checked. With
 * no service selected, or on a manual zone, the domain's mail host counts too. (Upstream also accepts Resend
 * and SES inbound hosts, which the fork does not use.)
 */
export async function isInboundMxPublished(domain: Pick<DomainRow, "hostname" | "receivingProvider" | "zoneId">): Promise<boolean | null> {
	const mailHost = process.env.MAIL_HOSTNAME?.trim() || `mail.${domain.hostname}`;
	const isCloudflare = (target: string) => /\.mx\.cloudflare\.net\.?$/i.test(target.trim());
	const isAny = (target: string) => same(target, mailHost) || isCloudflare(target);
	const matches = domain.receivingProvider === "cloudflare" && !isManualZone(domain.zoneId) ? isCloudflare : isAny;
	return hasPublicMx(domain.hostname, matches);
}

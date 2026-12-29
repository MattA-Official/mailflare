/*
 * (fork) The part of upstream's mail connector contract the fork uses. Mail providers are not plugins here
 * (Cloudflare Email Routing is built in, see docs/PORTING.md), so only the inbound message adapter is kept.
 */

/**
 * One live inbound message as the platform hands it over (a Worker `ForwardableEmailMessage`). Core decides what to
 * do with it (store, reject, forward); the adapter only reads it and carries out that decision.
 */
export type IncomingMailAdapter = {
	from: string;
	to: string;
	/** Header values by lower-case name. */
	headers: Record<string, string>;
	rawSize: number;
	raw(): Promise<ArrayBuffer>;
	/** Permanent failure: the sender gets a bounce. Throwing instead is a temporary failure they retry. */
	reject(reason: string): void;
	forward(destination: string, headers: Record<string, string>): Promise<void>;
};

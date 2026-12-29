export type SpamModelInput = {
	subject?: string | null;
	text?: string | null;
	html?: string | null;
	fromAddr?: string | null;
	replyTo?: string | null;
	attachments?: ReadonlyArray<{ filename?: string | null; type?: string | null; mimeType?: string | null }>;
	/**
	 * A From address can be faked and spamml cannot check it. An app that receives mail should pass `false`
	 * whenever DMARC did not pass (failed or missing). Only `false` turns the trusted lists off.
	 */
	senderVerified?: boolean;
	/** The user's own trusted addresses and domains. */
	trustedSenders?: ReadonlyArray<string>;
};

export type SpamModelResult = {
	/** Chance that the message is unwanted, 0 to 1. */
	probability: number;
	kind: "ham" | "spam" | "phishing";
	flagged: boolean;
	threshold: number;
	reasons: string[];
	/** Present when the sender is on a trusted list and `senderVerified` is not `false`: the mail is not flagged. */
	trusted?: true;
};

export const threshold: number;
/**
 * A sketch of the visible wording, at most 128 sorted numbers, for an app that wants to compare messages.
 * Two messages are much alike when a large share of their numbers is the same. Empty for very short text.
 */
export function fingerprint(email: SpamModelInput): number[];
export function score(email: SpamModelInput): SpamModelResult;
/** `true` when the address is on the built-in list. It says nothing about whether the sender is real. */
export function isTrustedSender(address: string): boolean;

import type { PluginContext } from "@mailflare/plugin-sdk";

/**
 * What a mailbox's "Spam" and "Not spam" clicks taught: for each clicked message only a sketch of its wording
 * (numbers, see spamml's `fingerprint`) and, for "Not spam", a number standing for the sender's domain.
 */
type Lesson = { words: number[]; domain: number };
export type Learned = { spam: Lesson[]; ham: Lesson[] };

const COLLECTION = "learned";
/** Per mailbox and per answer; the oldest go first. Keeps a record well under the storage limit. */
const KEEP = 50;
/** The share of wording two messages have in common before one counts as the other again. */
export const ALIKE = 0.5;
export const VERY_ALIKE = 0.8;

/** Estimated share of common word pairs (Jaccard over the smallest hashes), 0 to 1. */
export function similarity(a: number[], b: number[]): number {
	if (!a.length || !b.length) return 0;
	const size = Math.max(a.length, b.length);
	let i = 0, j = 0, seen = 0, both = 0;
	while (seen < size && (i < a.length || j < b.length)) {
		if (a[i] === b[j]) { both++; i++; j++; }
		else if (j >= b.length || a[i] < b[j]) i++;
		else j++;
		seen++;
	}
	return both / seen;
}

export function domainKey(address: string): number {
	const domain = address.slice(address.lastIndexOf("@") + 1).replace(/>.*$/, "").trim().toLowerCase();
	let hash = 0x811c9dc5;
	for (let i = 0; i < domain.length; i++) hash = Math.imul(hash ^ domain.charCodeAt(i), 0x01000193);
	return hash >>> 0;
}

export async function readLearned(ctx: PluginContext, mailboxId: string): Promise<Learned> {
	return (await ctx.storage?.get<Learned>(COLLECTION, mailboxId))?.data ?? { spam: [], ham: [] };
}

export async function learn(ctx: PluginContext, mailboxId: string, classification: "spam" | "ham", lesson: Lesson): Promise<void> {
	if (!lesson.words.length) return;
	const learned = await readLearned(ctx, mailboxId);
	// The newest answer wins over an older one about much the same wording.
	const others = (list: Lesson[]) => list.filter((item) => similarity(item.words, lesson.words) < VERY_ALIKE);
	const next: Learned = { spam: others(learned.spam), ham: others(learned.ham) };
	next[classification] = [...next[classification], lesson].slice(-KEEP);
	await ctx.storage?.put(COLLECTION, mailboxId, next);
}

/** How close new mail comes to each answer. "Not spam" only counts for the same sender domain. */
export function compare(learned: Learned, words: number[], domain: number): { spam: number; ham: number } {
	const best = (list: Lesson[]) => list.reduce((most, item) => Math.max(most, similarity(item.words, words)), 0);
	return { spam: best(learned.spam), ham: best(learned.ham.filter((item) => item.domain === domain)) };
}

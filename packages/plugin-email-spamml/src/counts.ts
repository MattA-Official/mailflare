import type { PluginContext } from "@mailflare/plugin-sdk";
import type { SpamModelResult } from "./model/spam-model.js";
import { bandOf, type Band } from "./signals";

/** `mistaken`: flagged mail someone marked "Not spam" that day. */
export type DayCounts = Record<Band | "total" | "phishing", number> & { mistaken?: number };

const COLLECTION = "counts";

/**
 * One record per UTC day holding numbers only: nothing about any message. Messages scored at the same moment can
 * overwrite each other's count, so treat the numbers as close, not exact.
 */
async function update(ctx: PluginContext, now: Date, change: (counts: DayCounts) => void): Promise<void> {
	const day = now.toISOString().slice(0, 10);
	const counts: DayCounts = (await ctx.storage?.get<DayCounts>(COLLECTION, day))?.data ?? { total: 0, flagged: 0, suspicious: 0, unsure: 0, ordinary: 0, phishing: 0 };
	change(counts);
	await ctx.storage?.put(COLLECTION, day, counts, { sort: Number(day.replaceAll("-", "")) });
}

export async function recordResult(ctx: PluginContext, result: SpamModelResult, now = new Date()): Promise<void> {
	await update(ctx, now, (counts) => {
		counts.total += 1;
		counts[bandOf(result)] += 1;
		if (result.kind === "phishing") counts.phishing += 1;
	});
}

/** A flag someone overturned. */
export async function recordMistake(ctx: PluginContext, now = new Date()): Promise<void> {
	await update(ctx, now, (counts) => { counts.mistaken = (counts.mistaken ?? 0) + 1; });
}

/** The last 30 days that had mail, newest first. */
export async function readCounts(ctx: PluginContext): Promise<(DayCounts & { day: string })[]> {
	const records = (await ctx.storage?.list<DayCounts>(COLLECTION, { limit: 30 })) ?? [];
	return records.map((record) => ({ day: record.id, ...record.data }));
}

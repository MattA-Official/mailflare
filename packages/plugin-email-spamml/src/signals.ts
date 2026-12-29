import type { PluginSpamSignal } from "@mailflare/plugin-sdk";
import { ALIKE, VERY_ALIKE } from "./learned";
import type { SpamModelResult } from "./model/spam-model.js";

export type Band = "flagged" | "suspicious" | "unsure" | "ordinary";

export function bandOf({ probability, flagged, trusted }: SpamModelResult): Band {
	if (flagged) return "flagged";
	// A trusted sender is never held against the message, whatever the model's number.
	if (trusted) return probability <= 0.02 ? "ordinary" : "unsure";
	if (probability >= 0.5) return "suspicious";
	return probability <= 0.02 ? "ordinary" : "unsure";
}

/** Points for mail the model doubts but does not flag. Much honest account mail lands here, so they are graded. */
function doubtfulScore(probability: number): number {
	if (probability >= 0.98) return 45;
	return probability >= 0.9 ? 25 : 15;
}

/**
 * A flag scores 90, so the model can file mail on its own. Passed sender checks take points off, which keeps it
 * below Mailflare's "relaxed" level. A trusted sender's mail is never flagged and adds no points.
 */
export function toSignals(result: SpamModelResult): PluginSpamSignal[] {
	const band = bandOf(result);
	if (band === "unsure") return [];
	// The model only names a kind for mail it flags.
	const metadata = { probability: Number(result.probability.toFixed(3)), ...(result.flagged ? { kind: result.kind } : {}) };
	if (band === "ordinary") return [{ id: "model_ham", score: -8, reason: "Content looks like ordinary mail", metadata }];
	const reason = result.reasons[0] ?? "Content looks like unwanted mail";
	return [band === "flagged" ? { id: "model_spam", score: 90, reason, metadata } : { id: "model_suspicious", score: doubtfulScore(result.probability), reason, metadata }];
}

/**
 * Adds what the mailbox's earlier clicks say. Mail much like reported spam gains points, unless the sender is proven
 * and known. Proven mail much like "Not spam" mail from the same domain loses the model's points against it.
 */
export function withLearned(signals: PluginSpamSignal[], alike: { spam: number; ham: number }, sender: { verified: boolean; known: boolean }): PluginSpamSignal[] {
	if (alike.spam >= ALIKE && alike.spam > alike.ham && !(sender.verified && sender.known)) {
		const score = alike.spam >= VERY_ALIKE ? 60 : 45;
		return [{ id: "learned_spam", score, reason: "Much like mail you marked as spam" }, ...signals.filter((signal) => signal.score > 0)];
	}
	if (alike.ham >= ALIKE && alike.ham > alike.spam && sender.verified) {
		return [...signals.filter((signal) => signal.score < 0), { id: "learned_ham", score: -8, reason: "Much like mail you marked as not spam" }];
	}
	return signals;
}

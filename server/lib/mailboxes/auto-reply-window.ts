import { getTableColumns, sql } from "drizzle-orm";
import { mailboxes } from "#db/schema";
import { isMissingColumnError } from "#lib/database-errors";

/**
 * Fork-only. The auto-reply window columns (migration 0112) selected without a table name, so
 * a query keeps working before the migration is applied: D1 reads an unknown double-quoted
 * column as a string literal, which maps to null here. Qualified, as Drizzle writes them in a
 * join, they would fail the whole query.
 */
function secondsColumn(name: string) {
	return sql<Date | null>`${sql.raw(`"${name}"`)}`.mapWith((value: unknown) => (typeof value === "number" ? new Date(value * 1000) : null));
}

export function autoReplyWindowColumns() {
	return {
		autoReplyStartAt: secondsColumn("auto_reply_start_at"),
		autoReplyEndAt: secondsColumn("auto_reply_end_at"),
	};
}

export function autoReplyActivatedAtColumn() {
	return secondsColumn("auto_reply_activated_at");
}

const WINDOW_KEYS = ["autoReplyStartAt", "autoReplyEndAt", "autoReplyActivatedAt"] as const;

/**
 * Fork-only. Runs a mailbox update and, if it fails because migration 0112 is not applied yet,
 * runs it again without the window columns.
 */
export async function updateWithoutMissingWindow<T extends Record<string, unknown>>(values: T, run: (values: T) => Promise<unknown>): Promise<void> {
	try {
		await run(values);
	} catch (error) {
		if (!isMissingColumnError(error) || !WINDOW_KEYS.some((key) => key in values)) throw error;
		const rest = { ...values };
		for (const key of WINDOW_KEYS) delete rest[key];
		if (Object.keys(rest).length) await run(rest);
	}
}

/** Fork-only. Every `mailboxes` column, for `select({ mailbox: mailboxRowColumns() })` in a join, with the 0112 columns made safe. */
export function mailboxRowColumns() {
	const { autoReplyStartAt: _start, autoReplyEndAt: _end, autoReplyActivatedAt: _activated, ...columns } = getTableColumns(mailboxes);
	return { ...columns, ...autoReplyWindowColumns(), autoReplyActivatedAt: autoReplyActivatedAtColumn() };
}

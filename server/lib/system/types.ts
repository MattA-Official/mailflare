import type { SetupCheckResult } from "@mailflare/plugin-sdk";
import type { CatalogPlugin } from "#lib/plugins/list-types";
import type { UpdateStatus } from "./versions";

/*
 * (fork) Upstream's types without `releases` and `rollbackWarning`, which come from looking up releases on GitHub:
 * not ported, because Workers Builds deploys what is committed (docs/PORTING.md). `update` is always null.
 */

export type CheckRow = {
	id: string;
	title: string;
	/** `system` or a plugin id. */
	owner: string;
	result: SetupCheckResult | null;
	run: () => Promise<SetupCheckResult>;
};

export type SystemItem = {
	id: string;
	name: string;
	kind: CatalogPlugin["kind"];
	version: string;
	inBuild: boolean;
	enabled: boolean;
	status: SetupCheckResult["status"];
	checks: { id: string; title: string; status: SetupCheckResult["status"]; message: string; fix: string | null }[];
	compatibility: { ok: boolean; problems: string[] };
	update: UpdateStatus | null;
};

export type SystemOverview = {
	systemVersion: string;
	system: SystemItem;
	items: SystemItem[];
	/** Null: the fork does not look up newer versions. */
	updatesCheckedAt: string | null;
};

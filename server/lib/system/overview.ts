import { buildPlugins } from "#lib/plugins/host";
import { catalog } from "#lib/plugins/catalog";
import { getPluginStates, isEnabledIn } from "#lib/plugins/state";
import { collectChecks, runChecks } from "./checks";
import { worstStatus } from "./checks-utils";
import type { CheckRow, SystemItem, SystemOverview } from "./types";
import { checkCompatibility } from "./versions";

const toItem = (checks: CheckRow[]): SystemItem["checks"] =>
	checks.map((check) => ({ id: check.id, title: check.title, status: check.result?.status ?? "warning", message: check.result?.message ?? "", fix: check.result?.fix ?? null }));

/**
 * Every app and plugin in this installation with its status, what is missing, its version and whether the
 * installed versions work together. Checks run now. (fork) Upstream also looks up newer versions and releases on
 * GitHub; the fork does not, because Workers Builds deploys what is committed.
 */
export async function getSystemOverview(env: CloudflareEnv): Promise<SystemOverview> {
	const built = new Set(buildPlugins().map((plugin) => plugin.id));
	const states = await getPluginStates(env);
	const rows = await runChecks(await collectChecks(env));
	const items: SystemItem[] = catalog.available.map((plugin) => {
		const checks = rows.filter((row) => row.owner === plugin.id);
		const inBuild = built.has(plugin.id);
		return {
			id: plugin.id,
			name: plugin.name,
			kind: plugin.kind,
			version: plugin.version,
			inBuild,
			enabled: inBuild && isEnabledIn(states, plugin.id),
			status: inBuild ? worstStatus(checks.flatMap((check) => (check.result ? [check.result] : []))) : "ok",
			checks: toItem(checks),
			compatibility: checkCompatibility(plugin, catalog.available, catalog.coreVersion, (id) => built.has(id)),
			update: null,
		};
	});
	const systemChecks = rows.filter((row) => row.owner === "system");
	const system: SystemItem = {
		id: "system",
		name: "Mailflare",
		kind: "feature",
		version: catalog.coreVersion,
		inBuild: true,
		enabled: true,
		status: worstStatus(systemChecks.flatMap((check) => (check.result ? [check.result] : []))),
		checks: toItem(systemChecks),
		compatibility: { ok: true, problems: [] },
		update: null,
	};
	return { systemVersion: catalog.coreVersion, system, items, updatesCheckedAt: null };
}

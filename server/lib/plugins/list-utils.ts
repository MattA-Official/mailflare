import type { CatalogPlugin, PluginListFile, PluginUsage } from "./list-types";

/*
 * Upstream's list helpers, as of 0.6.0, without the GitHub organisation naming: the fork builds only the packages in
 * its own repository, so `mailflare.config.json` names each plugin by its id.
 */

/**
 * Which plugins the next build should have: those in use, plus explicit installs, minus explicit removals, plus
 * whatever they require. A connector in use is kept whatever was chosen. An app is never dropped because it looks
 * unused: a legacy app stays, and so does one in use, until an admin removes it.
 */
export function wantedPlugins(available: CatalogPlugin[], usage: Map<string, PluginUsage>, choices: Map<string, "install" | "remove">): string[] {
	const byId = new Map(available.map((plugin) => [plugin.id, plugin]));
	const wanted = new Set<string>();
	const add = (id: string) => {
		const plugin = byId.get(id);
		if (!plugin || wanted.has(id)) return;
		wanted.add(id);
		plugin.requires.forEach(add);
	};
	for (const plugin of available) {
		const used = usage.get(plugin.id);
		const choice = choices.get(plugin.id);
		const removable = plugin.kind === "feature" || plugin.kind === "app";
		const kept = (!!used?.used || (plugin.kind === "app" && plugin.legacy)) && (!removable || choice !== "remove");
		if (plugin.required || kept || choice === "install") add(plugin.id);
	}
	return available.map((plugin) => plugin.id).filter((id) => wanted.has(id));
}

/** Why a plugin cannot be removed, or null. */
export function removalBlocker(id: string, available: CatalogPlugin[], usage: Map<string, PluginUsage>, wanted: string[]): string | null {
	const plugin = available.find((candidate) => candidate.id === id);
	if (!plugin) return "This plugin is not in the catalog";
	if (plugin.required) return `${plugin.name} is required by Mailflare`;
	const dependent = available.find((other) => other.id !== id && wanted.includes(other.id) && other.requires.includes(id));
	if (dependent) return `${dependent.name} needs this plugin`;
	if (plugin.app?.menu && !available.some((other) => other.app?.menu && other.id !== id && wanted.includes(other.id))) return "At least one app must stay";
	const used = usage.get(id);
	return plugin.kind !== "feature" && used?.used ? used.reason : null;
}

/**
 * Plugins that changed their id before plugins declared `mailflare.oldNames`. Same as `RENAMED_PLUGINS` in
 * scripts/resolve-plugins-utils.mjs. Later renames come from the plugin itself: see `renameMap`.
 */
export const RENAMED_PLUGINS: Record<string, string> = { tracking: "email-tracking" };

/** Old id to current id: the built-in `RENAMED_PLUGINS` plus every plugin's own `oldNames`. */
export function renameMap(available: Pick<CatalogPlugin, "id" | "oldNames">[]): Record<string, string> {
	return { ...RENAMED_PLUGINS, ...Object.fromEntries(available.flatMap((plugin) => (plugin.oldNames ?? []).map((name): [string, string] => [name, plugin.id]))) };
}

/**
 * (fork) The `mailflare.config.json` that builds `wanted`, keeping the other settings (such as `entry`) of the list
 * this build was made from. Upstream commits it through a GitHub workflow; here the admin commits it, because Workers
 * Builds builds what is in the repository.
 */
export function nextListText(wanted: string[], available: Pick<CatalogPlugin, "id" | "version">[], entry?: string): string {
	const plugins = Object.fromEntries(wanted.map((id) => [id, available.find((plugin) => plugin.id === id)?.version]).filter((pair): pair is [string, string] => !!pair[1]).sort(([a], [b]) => a.localeCompare(b)));
	const list: PluginListFile = { ...(entry ? { entry } : {}), plugins };
	return `${JSON.stringify(list, null, "\t")}\n`;
}

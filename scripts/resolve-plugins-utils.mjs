/** Pure rules for choosing which plugins a build includes (implementations/PLUGINS.md §4 and §10). */
import { createdMigrationTables, MIGRATION_FOLDERS } from "./plugin-migration-files.mjs";

export const PRESETS = ["minimal", "full", "legacy"];

function parseVersion(version) {
	const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
	if (!match) throw new Error(`Invalid version "${version}"`);
	return match.slice(1).map(Number);
}

function compare(a, b) {
	const left = parseVersion(a);
	const right = parseVersion(b);
	for (let i = 0; i < 3; i += 1) if (left[i] !== right[i]) return left[i] - right[i];
	return 0;
}

/** `^1.2.3` is ">=1.2.3 <2.0.0", `^0.6.0` is ">=0.6.0 <0.7.0", `~1.2.3` is ">=1.2.3 <1.3.0". */
function expandRange(part) {
	const match = /^([\^~])(\d+)\.(\d+)\.(\d+)$/.exec(part);
	if (!match) return [part];
	const [, sign, major, minor, patch] = match;
	const floor = `>=${major}.${minor}.${patch}`;
	const [x, y, z] = [Number(major), Number(minor), Number(patch)];
	if (sign === "~") return [floor, `<${x}.${y + 1}.0`];
	if (x > 0) return [floor, `<${x + 1}.0.0`];
	return [floor, y > 0 ? `<0.${y + 1}.0` : `<0.0.${z + 1}`];
}

/** Space-separated comparators, all of which must hold: ">=0.5.0 <1.0.0", "^1.2.0", "~1.2.0". A missing range is compatible. */
export function satisfies(version, range) {
	if (!range || range === "*") return true;
	return range.trim().split(/\s+/).flatMap(expandRange).every((part) => {
		const match = /^(>=|<=|>|<|=)?(\d+\.\d+\.\d+)$/.exec(part);
		if (!match) throw new Error(`Unsupported version range "${range}"`);
		const [, operator = "=", wanted] = match;
		const result = compare(version, wanted);
		return { ">=": result >= 0, "<=": result <= 0, ">": result > 0, "<": result < 0, "=": result === 0 }[operator];
	});
}

const stringList = (value, what) => {
	if (value === undefined) return [];
	if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) throw new Error(`${what} must be a list of plugin ids`);
	return value;
};

/** The GitHub account that holds the plugins `mailflare.config.json` names without an owner. */
export const PLUGIN_ORGANIZATION = "coworkinc";

const PLUGIN_KEY = /^(?:([\w.-]+)\/)?([a-z0-9][a-z0-9-]*)$/;
const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[\w.]+)?$/;

/**
 * One entry of `plugins`: `"<name>": "<version>"` is the repository `<name>` of the main organization,
 * `"<owner>/<name>": "<version>"` is the repository `<name>` of that GitHub account. The plugin id is `<name>`.
 */
export function listEntry(key, version, organization = PLUGIN_ORGANIZATION) {
	const match = PLUGIN_KEY.exec(key);
	if (!match) throw new Error(`plugins: "${key}" is not a plugin name (use name or owner/name)`);
	if (typeof version !== "string" || !EXACT_VERSION.test(version)) throw new Error(`plugins.${key} must be one exact version such as 1.2.3`);
	return { key, id: match[2], owner: match[1] ?? null, repo: `${match[1] ?? organization}/${match[2]}`, version };
}

/**
 * `mailflare.config.json`: `{ "plugins": { "<name>": "1.2.3" } }`, each plugin at one exact version (empty or
 * missing: every plugin Mailflare ships, at the version it ships). Returns the plugin ids (`plugins`) and the entries.
 * The first shape, a list of ids without versions, is still read: each plugin at the version Mailflare ships.
 */
/**
 * Plugins that changed their id before plugins carried `mailflare.oldNames`: a list written then still names the old
 * one. Same as `RENAMED_PLUGINS` in server/lib/plugins/list-utils.ts.
 */
export const RENAMED_PLUGINS = { tracking: "email-tracking" };

export function parseListFile(text, organization = PLUGIN_ORGANIZATION) {
	const data = JSON.parse(text);
	if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("The config file must be a JSON object");
	const value = data.plugins;
	let entries;
	if (value === undefined) entries = [];
	else if (Array.isArray(value)) entries = stringList(value, "plugins").map((old) => RENAMED_PLUGINS[old] ?? old).map((id) => ({ key: id, id, owner: null, repo: null, version: null }));
	// The old version was released under the old id only, so a renamed plugin takes no version.
	else if (value && typeof value === "object") entries = Object.entries(value).map(([key, version]) => (RENAMED_PLUGINS[key] ? { key: RENAMED_PLUGINS[key], id: RENAMED_PLUGINS[key], owner: null, repo: null, version: null } : listEntry(key, version, organization)));
	else throw new Error("plugins must map each plugin to its version, for example { \"app-email\": \"1.0.0\" }");
	const seen = new Set();
	for (const entry of entries) {
		if (seen.has(entry.id)) throw new Error(`plugins names ${entry.id} twice`);
		seen.add(entry.id);
	}
	// `entry`: the app an account opens first. A wrong type is ignored here and reported by the resolver.
	const entry = typeof data.entry === "string" ? { entry: data.entry } : {};
	// Features switched off: no default is added for them.
	const off = Object.entries(data.features ?? {}).filter(([, on]) => on === false).map(([feature]) => feature);
	if (off.length) entry.disabled = off;
	return { plugins: entries.map((entry) => entry.id), entries, ...entry };
}

export class PluginVersionMismatch extends Error {
	constructor(entry, checkout) {
		super(`mailflare.config.json asks for ${entry.id} ${entry.version}, but your checkout in packages/plugin-${entry.id} is ${checkout}; set it to "${checkout}", or check out ${entry.version} there`);
		this.entry = entry;
		this.checkout = checkout;
	}
}

/**
 * Which plugins the build downloads: every listed plugin Mailflare does not ship in `packages/`. A shipped plugin is
 * used from `packages/`, so the list must name it at the shipped version and without an owner: two copies of one
 * plugin cannot be installed side by side. `bundled` maps the shipped plugin ids to their versions.
 */
export function pluginDownloads(entries, bundled) {
	const downloads = {};
	for (const entry of entries) {
		if (!entry.version) continue;
		const shipped = bundled.get(entry.id);
		if (shipped !== undefined) {
			if (entry.owner) throw new Error(`mailflare.config.json takes ${entry.id} from ${entry.repo}, but this Mailflare already has ${entry.id} built in; list it as "${entry.id}"`);
			if (shipped !== entry.version) throw new Error(`mailflare.config.json asks for ${entry.id} ${entry.version}, but this Mailflare has ${entry.id} ${shipped} built in; set it to "${shipped}", or update Mailflare to a release that has ${entry.version}`);
			continue;
		}
		downloads[entry.id] = { repo: entry.repo, version: entry.version };
	}
	return downloads;
}

/** Downloads as `{ "<id>": { "repo": "owner/name", "version": "1.2.3" } }`, checked before anything is cloned. */
export function parsePinnedPlugins(value) {
	if (value === undefined) return {};
	if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("downloads must map a plugin id to its repository and version");
	const result = {};
	for (const [id, pin] of Object.entries(value)) {
		if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`"${id}" is not a plugin id`);
		if (!pin || typeof pin !== "object" || typeof pin.repo !== "string" || typeof pin.version !== "string") throw new Error(`${id} needs a repository and a version`);
		if (!/^[\w.-]+\/[\w.-]+$/.test(pin.repo)) throw new Error(`${id}: the repository must be owner/repository`);
		if (!EXACT_VERSION.test(pin.version)) throw new Error(`${id} must be one exact version such as 1.2.3`);
		result[id] = { repo: pin.repo, version: pin.version };
	}
	return result;
}

/**
 * `requires` and `uses` in a manifest: a list of ids (the first shape) or a map from id to version range.
 * Returns a map; a plain id has no range, which counts as compatible.
 */
export function dependencyMap(value, what = "dependencies") {
	if (value === undefined || value === null) return {};
	if (Array.isArray(value)) {
		if (value.some((item) => typeof item !== "string")) throw new Error(`${what} must be a list of plugin ids`);
		return Object.fromEntries(value.map((id) => [id, "*"]));
	}
	if (typeof value !== "object" || Object.values(value).some((range) => typeof range !== "string")) throw new Error(`${what} must be a list of ids or a map from id to version range`);
	return { ...value };
}

/** Paths and routes that belong to the system; no app may claim them. */
export const RESERVED_ROUTES = ["auth", "admin", "plugins", "setup", "devices", "api-keys", "mobile", "internal", "queues", "domains", "accounts", "settings"];

/** Every app names its entry address, label, icon and the routes it owns; two apps never claim the same one. */
export function validateApps(catalog) {
	const apps = catalog.filter((plugin) => plugin.kind === "app" && plugin.app);
	const owners = new Map();
	const claim = (kind, value, id) => {
		const clash = owners.get(`${kind}:${value}`);
		if (clash && clash !== id) throw new Error(`Apps ${clash} and ${id} both claim the ${kind} "${value}"`);
		owners.set(`${kind}:${value}`, id);
	};
	for (const plugin of apps) {
		const { app, id } = plugin;
		if (typeof app.href !== "string" || !app.href.startsWith("/")) throw new Error(`App ${id}: href must be an address starting with "/"`);
		if (typeof app.labelKey !== "string" || typeof app.order !== "number") throw new Error(`App ${id}: labelKey and order are required`);
		if (app.icon !== undefined && typeof app.icon !== "string") throw new Error(`App ${id}: icon must be a file in its package or an https address`);
		claim("page", app.href, id);
		for (const page of app.pages ?? []) {
			if (!page.startsWith("/")) throw new Error(`App ${id}: page "${page}" must start with "/"`);
			claim("page", page, id);
		}
		for (const route of app.routes ?? []) {
			if (RESERVED_ROUTES.includes(route.split("/")[0])) throw new Error(`App ${id} claims the system route "${route}"`);
			claim("route", route, id);
		}
	}
}

/** Names of the tables the schema file defines. */
export function schemaTableNames(source) {
	return [...source.matchAll(/(?:sqliteTable|table)\(\s*"([a-z0-9_]+)"/g)].map((match) => match[1]);
}

/**
 * Tables a plugin owns (`mailflare.tables`). Existing apps may claim tables from the core schema.
 * Otherwise the owning plugin supplies the creation migration for each dialect.
 */
export function validateOwnedTables(catalog, schemaTables, migrationFiles = new Map()) {
	const known = new Set(schemaTables);
	const owners = new Map();
	for (const plugin of catalog) {
		if (plugin.tables === undefined) continue;
		if (!Array.isArray(plugin.tables) || plugin.tables.some((table) => typeof table !== "string" || !/^[a-z_][a-z0-9_]*$/.test(table))) throw new Error(`Plugin ${plugin.id}: tables must be a list of lowercase SQL table names`);
		for (const file of plugin.files ?? []) if (!plugin.tables.includes(file.table) || typeof file.column !== "string") throw new Error(`Plugin ${plugin.id}: files must name a column of one of its own tables`);
		for (const table of plugin.tables) {
			if (known.has(table) && plugin.kind !== "app") throw new Error(`Plugin ${plugin.id} cannot claim core table "${table}"`);
			const clash = owners.get(table);
			if (clash && clash !== plugin.id) throw new Error(`Plugins ${clash} and ${plugin.id} both own the table "${table}"`);
			owners.set(table, plugin.id);
		}
	}
	for (const plugin of catalog) {
		const files = migrationFiles.get(plugin.id);
		for (const [dialect, folder] of Object.entries(MIGRATION_FOLDERS)) {
			const creates = createdMigrationTables(files?.[dialect] ?? []);
			for (const table of plugin.tables ?? []) {
				if (!known.has(table) && !creates.has(table)) throw new Error(`Plugin ${plugin.id} owns "${table}" but no migration in migrations/${folder} creates it`);
			}
			for (const table of creates) {
				if (owners.get(table) !== plugin.id && (!known.has(table) || plugin.kind !== "app")) throw new Error(`Plugin ${plugin.id} creates "${table}" in migrations/${folder} but does not own it`);
			}
		}
	}
	return owners;
}

/** Plugins ordered so each comes after the ones it requires or uses (those that are in the list). */
export function orderByDependencies(plugins) {
	const byId = new Map(plugins.map((plugin) => [plugin.id, plugin]));
	const done = new Set();
	const ordered = [];
	const visit = (plugin, path) => {
		if (done.has(plugin.id) || path.includes(plugin.id)) return;
		for (const needed of [...Object.keys(dependencyMap(plugin.requires)), ...Object.keys(dependencyMap(plugin.uses))]) if (byId.has(needed)) visit(byId.get(needed), [...path, plugin.id]);
		done.add(plugin.id);
		ordered.push(plugin);
	};
	for (const plugin of plugins) visit(plugin, []);
	return ordered;
}

/**
 * Structural rules of the catalog, independent of what a build selects (implementations/APP-PLUGINS.md):
 * an app never requires a plugin, hard dependencies have no cycle, and a dependency must exist.
 */
export function validateCatalog(catalog) {
	const byId = new Map(catalog.map((plugin) => [plugin.id, plugin]));
	for (const plugin of catalog) {
		for (const needed of Object.keys(dependencyMap(plugin.requires, `${plugin.id} requires`))) {
			const target = byId.get(needed);
			if (!target) throw new Error(`Plugin ${plugin.id} requires ${needed}, which is not a known plugin`);
			if (plugin.kind === "app" && target.kind !== "app") throw new Error(`App ${plugin.id} requires the plugin ${needed}; an app may only require other apps`);
		}
	}
	validateApps(catalog);
	const state = new Map();
	const visit = (id, path) => {
		if (state.get(id) === "done") return;
		if (state.get(id) === "open") throw new Error(`Plugins require each other in a cycle: ${[...path.slice(path.indexOf(id)), id].join(" -> ")}`);
		state.set(id, "open");
		for (const needed of Object.keys(dependencyMap(byId.get(id).requires))) visit(needed, [...path, id]);
		state.set(id, "done");
	};
	for (const plugin of catalog) visit(plugin.id, []);
}

function hasSendingProvider(catalog, selected) {
	return catalog.some((plugin) => plugin.sends && selected.has(plugin.id));
}

/**
 * The ids to build, in catalog order, plus warnings. `catalog` is `[{ id, kind, legacy, required, requires, uses, mailflare, version }]`.
 *
 * - No readable list, or an empty `plugins` list, means every plugin (`full`): the build cannot tell what the
 *   admin chose, and the runtime check shows only what is on, so nothing the admin installed disappears and
 *   nothing removed comes back.
 * - A non-empty `plugins` list builds exactly those, plus what is required.
 * - `required` are the ids the build environment cannot do without, whatever else says.
 */
export function selectPlugins({ catalog, list, preset, coreVersion, required = [] }) {
	if (preset && !PRESETS.includes(preset)) throw new Error(`Unknown plugin preset "${preset}" (use ${PRESETS.join(", ")})`);
	validateCatalog(catalog);
	const byId = new Map(catalog.map((plugin) => [plugin.id, plugin]));
	const warnings = [];
	const selected = new Set([...required, ...catalog.filter((plugin) => plugin.required).map((plugin) => plugin.id)]);
	const legacy = catalog.filter((plugin) => plugin.legacy);
	if (preset === "full" || (!preset && !list?.plugins.length)) for (const plugin of catalog) selected.add(plugin.id);
	else if (preset === "legacy") for (const plugin of legacy) selected.add(plugin.id);
	else if (!preset) {
		for (const id of list.plugins) {
			// A list written by another release may name a plugin this one does not have: that must not break the build.
			if (byId.has(id)) selected.add(id);
			else warnings.push(`Ignoring unknown plugin "${id}" from mailflare.config.json`);
		}
	}
	for (const id of selected) {
		const plugin = byId.get(id);
		if (plugin.mailflare && !satisfies(coreVersion, plugin.mailflare)) throw new Error(`Plugin ${id} supports Mailflare ${plugin.mailflare}, not ${coreVersion}`);
		for (const [needed, range] of Object.entries(dependencyMap(plugin.requires, `${id} requires`))) {
			if (!selected.has(needed)) throw new Error(`Plugin ${id} requires ${needed}, which is not in this build`);
			const have = byId.get(needed).version;
			if (have && !satisfies(have, range)) throw new Error(`Plugin ${id} needs ${needed} ${range}; this build has ${have}`);
		}
		for (const [wanted, range] of Object.entries(dependencyMap(plugin.uses, `${id} uses`))) {
			const have = byId.get(wanted)?.version;
			if (selected.has(wanted) && have && !satisfies(have, range)) warnings.push(`${id} works better with ${wanted} ${range}; this build has ${have}, so that link is off`);
		}
	}
	if (preset === "minimal") {
		// The smallest build still has one app and a way to send system mail.
		const apps = catalog.filter((plugin) => plugin.kind === "app").sort((a, b) => (a.app?.order ?? 999) - (b.app?.order ?? 999));
		if (apps.length && ![...selected].some((id) => byId.get(id).kind === "app")) selected.add(apps[0].id);
		if (!hasSendingProvider(catalog, selected)) for (const plugin of catalog) if (plugin.sends) selected.add(plugin.id);
	}
	if (catalog.some((plugin) => plugin.kind === "app") && ![...selected].some((id) => byId.get(id).kind === "app")) throw new Error("A build needs at least one app");
	// A provider is not an app: system mail (password resets, invitations) needs one even with no Email app.
	if (catalog.some((plugin) => plugin.sends) && !hasSendingProvider(catalog, selected)) throw new Error("A build needs at least one mail provider that can send (email-cloudflare, email-resend, email-ses or email-smtp)");
	return { ids: catalog.map((plugin) => plugin.id).filter((id) => selected.has(id)), warnings };
}

const PATCHED_GLOBALS = /\b(?:globalThis|self|window|global)\s*(?:\.\s*(?:fetch|crypto|Response|Request)|\[\s*["'](?:fetch|crypto|Response|Request)["']\s*\])\s*=(?!=)|\b(?:Response|Request|Crypto|SubtleCrypto)\.prototype\.\w+\s*=(?!=)|Object\.(?:defineProperty|assign)\(\s*(?:globalThis|global|self|window)\b/;

/** Why a plugin may not make this import, or null when it may. `inside` says the target stays in the package. */
export function importViolation(specifier, { dependencies, inside, app = false, coreDependencies = [], isolated = false, own = null }) {
	if (specifier.startsWith(".") || specifier.startsWith("/")) return inside ? null : "reaches outside the plugin package";
	if (specifier === "@mailflare/plugin-sdk" || specifier === "@mailflare/plugin-sdk/ui" || specifier === "@mailflare/plugin-sdk/mail" || specifier === "@mailflare/plugin-sdk/platform" || specifier === "@mailflare/plugin-sdk/video" || specifier === "@mailflare/plugin-sdk/aws") return null;
	// Apps never import each other: a link between apps is a service or a register entry. The package's own name is fine.
	if (app && /^@mailflare\/plugin-app-/.test(specifier) && specifier.split("/").slice(0, 2).join("/") !== own) return "imports another app; use a service or a register entry";
	// An app that is moved out of core (`isolated`) uses the plugin SDK only; the others still run on the system layer.
	// The fork's system layer is `#lib`, `#db` and `#handlers` (upstream's `@/`).
	if (specifier.startsWith("@/") || /^#(?:lib|db|handlers)(?:\/|$)/.test(specifier)) return app && !isolated ? null : isolated ? "imports core code; an isolated app uses the plugin SDK only" : "imports core code; use the plugin SDK";
	if (specifier.startsWith("cloudflare:")) return "reaches platform bindings directly";
	const parts = specifier.split("/");
	const name = specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
	return dependencies.includes(name) || (app && (coreDependencies.includes(name) || name === "next" || name === "react" || name === "react-dom")) ? null : `imports "${name}", which is not one of its dependencies`;
}

export function patchesGlobals(source) {
	return PATCHED_GLOBALS.test(source);
}

/**
 * The database driver the build environment names, if any: MAILFLARE_DB_DRIVER, else what the runtime
 * variables say. `resolve` is `resolveDatabaseConfig` of src/db/dialect.ts.
 */
export function buildDatabaseDriver(env, resolve) {
	const named = env.MAILFLARE_DB_DRIVER?.trim();
	const url = env.DATABASE_URL?.trim() || env.TURSO_DATABASE_URL?.trim();
	try {
		if (named) return resolve({ DATABASE_DRIVER: named, DATABASE_URL: url || "unset:" }).driver;
		if (url) return resolve({ DATABASE_URL: url, DATABASE_DRIVER: env.DATABASE_DRIVER }).driver;
		// A driver without a URL is the Hyperdrive case.
		if (env.DATABASE_DRIVER?.trim()) return resolve({ DATABASE_DRIVER: env.DATABASE_DRIVER, DATABASE_URL: "unset:" }).driver;
	} catch (error) {
		if (named) throw error;
	}
	return null;
}

/**
 * The storage connector the build cannot do without: `storage-r2` for a Worker build, unless B2 or S3 is named
 * at build time (their secrets are usually only set at runtime, so MAILFLARE_STORAGE says so). The self-hosted
 * and Vercel builds bring their own bucket and need no connector.
 */
export function storageRequired(env) {
	if (env.MAILFLARE_RUNTIME === "node" || env.MAILFLARE_RUNTIME === "vercel" || env.VERCEL) return null;
	const named = env.MAILFLARE_STORAGE?.trim().toLowerCase();
	if (named === "b2" || named === "s3") return null;
	if (env.B2_BUCKET || env.S3_BUCKET) return null;
	return "storage-r2";
}

/** Every plugin the list names with a version must be present at exactly that version (shipped, or put there by the fetch step). */
export function validateListVersions(catalog, entries) {
	for (const entry of entries ?? []) {
		if (!entry.version) continue;
		const found = catalog.find((plugin) => plugin.id === entry.id);
		if (!found) throw new Error(`mailflare.config.json asks for ${entry.id} ${entry.version} (${entry.repo}), but it was not downloaded; run "node scripts/fetch-plugins.mjs"`);
		if (found.version !== entry.version) throw new Error(`mailflare.config.json asks for ${entry.id} ${entry.version}, but this build has ${entry.id} ${found.version}`);
	}
}

/** Every plugin that states an SDK range (`mailflare.sdk`) must fit the SDK of this build. */
export function validateSdkRanges(catalog, sdkVersion) {
	for (const plugin of catalog) if (plugin.sdk && !satisfies(sdkVersion, plugin.sdk)) throw new Error(`Plugin ${plugin.id} needs plugin SDK ${plugin.sdk}; this build has ${sdkVersion}`);
}


/** Oldest releases this Mailflare can run with. A list that pins an older one is built with this version instead. */
export const MINIMUM_PLUGIN_VERSIONS = { "app-email": "1.1.0" };

/** Raises official plugins pinned below what this core needs, so updating Mailflare alone never leaves mail unreceived. */
export function withMinimumVersions(entries, organization = PLUGIN_ORGANIZATION, minimums = MINIMUM_PLUGIN_VERSIONS) {
	const parts = (version) => version.split(".").map(Number);
	const older = (a, b) => {
		const [x, y] = [parts(a), parts(b)];
		const at = x.findIndex((value, index) => value !== y[index]);
		return at >= 0 && x[at] < y[at];
	};
	return entries.map((entry) => {
		const minimum = minimums[entry.id];
		const official = !entry.owner || entry.owner === organization;
		return minimum && official && entry.version && older(entry.version, minimum) ? { ...entry, version: minimum } : entry;
	});
}

/**
 * A plugin can ask for a feature rather than a plugin: `mailflare.needs` maps a feature to its default,
 * `"<name>@1.2.3"`, and `mailflare.provides` says which features a plugin fills. A list that names any provider of the
 * feature has chosen; `"features": { "<feature>": false }` in `mailflare.config.json` chooses none.
 *
 * Features that used to be part of something else: a list that pins the app below `before` and names no provider was
 * written when the app (or core) did this itself, so it keeps that behaviour instead of getting today's default.
 */
export const KEPT_PROVIDERS = [{ feature: "spam-filter", app: "app-email", before: "1.1.0", plugin: "email-spamlite", version: "0.1.0", providers: ["email-spamlite", "email-spamml"] }];

export function keepPreviousProviders(entries, disabled = [], organization = PLUGIN_ORGANIZATION) {
	const added = KEPT_PROVIDERS.filter((kept) => {
		const app = entries.find((entry) => entry.id === kept.app);
		return app?.version && compare(app.version, kept.before) < 0 && !disabled.includes(kept.feature) && !entries.some((entry) => kept.providers.includes(entry.id));
	}).map((kept) => listEntry(kept.plugin, kept.version, organization));
	return [...entries, ...added];
}

/**
 * The list plus what its plugins cannot do without: every `requires` the build has, then the default of each needed
 * feature nothing listed provides. Repeats until nothing is added, so a dependency brings its own.
 */
export function withDependencies(entries, catalog, disabled = [], organization = PLUGIN_ORGANIZATION) {
	const byId = new Map(catalog.map((plugin) => [plugin.id, plugin]));
	const result = [...entries];
	const has = (id) => result.some((entry) => entry.id === id);
	const provided = (feature) => result.some((entry) => [byId.get(entry.id)?.provides ?? []].flat().includes(feature));
	const manifests = () => result.map((entry) => byId.get(entry.id)).filter(Boolean);
	for (let size = -1; size !== result.length;) {
		size = result.length;
		for (const plugin of manifests()) {
			for (const id of Object.keys(plugin.requires && !Array.isArray(plugin.requires) ? plugin.requires : {})) {
				if (!has(id) && byId.has(id)) result.push(listEntry(id, byId.get(id).version, organization));
			}
		}
		// Required plugins are in before defaults are chosen: one of them may provide the feature.
		if (size !== result.length) continue;
		for (const plugin of manifests()) {
			for (const [feature, spec] of Object.entries(plugin.needs ?? {})) {
				if (disabled.includes(feature) || provided(feature)) continue;
				const at = String(spec).lastIndexOf("@");
				if (at < 1) throw new Error(`Plugin ${plugin.id}: needs.${feature} must be "<name>@1.2.3"`);
				const entry = listEntry(spec.slice(0, at), spec.slice(at + 1), organization);
				if (!has(entry.id)) result.push(entry);
			}
		}
	}
	return result;
}

/** For each plugin, the app in the build it belongs to: itself when it is an app, else the first app it requires, then uses. */
export function pluginOwners(plugins, selected) {
	const apps = new Set(selected.filter((plugin) => plugin.app).map((plugin) => plugin.id));
	const ids = (needs) => (Array.isArray(needs) ? needs.map((need) => need.split("@")[0]) : Object.keys(needs ?? {}));
	return Object.fromEntries(
		plugins.flatMap((plugin) => {
			const owner = [plugin.id, ...ids(plugin.requires), ...ids(plugin.uses)].find((id) => apps.has(id));
			return owner ? [[plugin.id, owner]] : [];
		}),
	);
}

#!/usr/bin/env node
/**
 * Chooses the apps and plugins of this build, as upstream's scripts/resolve-plugins.mjs does, from the packages in this
 * repository only: the fork never downloads a plugin (docs/PORTING.md, "Apps and plugins").
 *
 * Inputs: packages/* with a "mailflare" field in package.json, `mailflare.config.json`, and the optional
 * MAILFLARE_PLUGINS_PRESET (minimal, full, legacy).
 *
 * Outputs:
 * - `resolvePlugins()` for nuxt.config.ts, which extends the Nuxt layer of every app in the build (an app left out
 *   brings no pages, components or handlers);
 * - run as a script (`bun run plugins:resolve`, part of `prepare:gen`): checks the import rules and writes
 *   `server/generated/plugins/` (alias `#plugins`, upstream's `src/plugins/generated*`: `generated.ts`, `generated-video.ts`,
 *   `catalog.json` and `generated-migrations.json`), gitignored, and copies each app's icon to `public/app-icons/`
 *   (gitignored too).
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { dependencyMap, importViolation, orderByDependencies, parseListFile, patchesGlobals, PLUGIN_ORGANIZATION, schemaTableNames, selectPlugins, validateListVersions, validateOwnedTables, validateSdkRanges } from "./resolve-plugins-utils.mjs";

const defaultRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

/** Every package under packages/ whose package.json has a `mailflare` manifest. */
export function readCatalog(root = defaultRoot) {
	const packagesDir = join(root, "packages");
	if (!existsSync(packagesDir)) return [];
	const seen = new Map();
	return readdirSync(packagesDir).sort().flatMap((directory) => {
		const manifest = join(packagesDir, directory, "package.json");
		if (!existsSync(manifest)) return [];
		const pkg = readJson(manifest);
		if (!pkg.mailflare) return [];
		if (seen.has(pkg.mailflare.id)) throw new Error(`Plugin ${pkg.mailflare.id} is in both packages/${seen.get(pkg.mailflare.id)} and packages/${directory}`);
		seen.set(pkg.mailflare.id, directory);
		return [{
			...pkg.mailflare,
			package: pkg.name,
			version: pkg.version,
			directory: join(packagesDir, directory),
			dependencies: Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies }),
			layer: existsSync(join(packagesDir, directory, "nuxt.config.ts")),
			// A package that exports `./video` brings a video provider for the Calls app (upstream's `videoProvider`).
			videoProvider: !!pkg.exports?.["./video"],
		}];
	});
}

/** The parsed `mailflare.config.json`, or null when there is none or it cannot be read (then every plugin is built). */
function readList(root, warn) {
	const listPath = join(root, "mailflare.config.json");
	if (!existsSync(listPath)) return null;
	try {
		return parseListFile(readFileSync(listPath, "utf8"));
	} catch (error) {
		// An unreadable list builds everything rather than removing a feature.
		warn(`mailflare.config.json is unreadable, building every plugin: ${error.message}`);
		return null;
	}
}

/**
 * What this build contains. Synchronous and free of side effects, so nuxt.config.ts can call it.
 * `layers` are the directories of the selected packages that are Nuxt layers, in dependency order.
 */
export function resolvePlugins({ root = defaultRoot, env = process.env, warn = console.warn } = {}) {
	const catalog = readCatalog(root);
	validateOwnedTables(catalog, schemaTableNames(readFileSync(join(root, "server", "db", "schema", "index.ts"), "utf8")));
	const list = readList(root, warn);
	const coreVersion = readJson(join(root, "package.json")).version;
	validateSdkRanges(catalog, readJson(join(root, "packages", "plugin-sdk", "package.json")).version);
	// The fork builds only what is in packages/, so a version the list names must be the one in the repository.
	validateListVersions(catalog, list?.entries);
	const preset = env.MAILFLARE_PLUGINS_PRESET?.trim() || undefined;
	// D1 and R2 are the only database and storage, and stay in the system layer, so nothing is required by the environment.
	const { ids, warnings } = selectPlugins({ catalog, list, preset, coreVersion, required: [] });
	for (const warning of warnings) warn(warning);
	const selected = orderByDependencies(catalog.filter((plugin) => ids.includes(plugin.id)));
	const entry = list?.entry ?? "app-email";
	if (list?.entry && !selected.some((plugin) => plugin.id === entry && plugin.app)) warn(`"entry" in mailflare.config.json names "${entry}", which is not an app in this build; accounts open the default page`);
	return { catalog, ids, selected, entry, preset: preset ?? null, coreVersion, layers: selected.filter((plugin) => plugin.layer).map((plugin) => plugin.directory) };
}

/** The server entry of every package (`src/index.ts`), as upstream's guard checks it. Fails on a forbidden import. */
async function guardImports(root, plugin) {
	const { build } = await import("esbuild");
	const violations = [];
	const entries = [join(plugin.directory, "src", "index.ts"), ...(plugin.videoProvider ? [join(plugin.directory, "src", "video.ts")] : [])].filter((file) => existsSync(file));
	if (!entries.length) return;
	const coreDependencies = plugin.kind === "app" ? Object.keys(readJson(join(root, "package.json")).dependencies ?? {}) : [];
	await build({
		entryPoints: entries,
		bundle: true,
		write: false,
		outdir: join(plugin.directory, ".guard"),
		logLevel: "silent",
		// The plugin's own tsconfig must not map paths into core.
		tsconfigRaw: "{}",
		plugins: [{
			name: "import-guard",
			setup(builder) {
				builder.onResolve({ filter: /.*/ }, (args) => {
					if (args.kind === "entry-point") return null;
					const local = args.path.startsWith(".") || args.path.startsWith("/");
					const inside = local && !relative(plugin.directory, resolve(args.resolveDir, args.path)).split(sep).includes("..");
					const reason = importViolation(args.path, { dependencies: plugin.dependencies, inside, app: plugin.kind === "app", coreDependencies, isolated: !!plugin.isolated, own: plugin.package });
					if (reason) violations.push(`${relative(root, args.importer)}: "${args.path}" ${reason}`);
					return local && !reason ? null : { external: true };
				});
				builder.onLoad({ filter: /\.[cm]?[jt]sx?$/ }, (args) => {
					if (patchesGlobals(readFileSync(args.path, "utf8"))) violations.push(`${relative(root, args.path)}: patches a global`);
					return null;
				});
			},
		}],
	});
	if (violations.length) throw new Error(`Plugin ${plugin.id} breaks the import rules:\n  ${violations.join("\n  ")}`);
}

const BREAKPOINT = "--> statement-breakpoint";

/**
 * The numbered SQL files of a plugin (`migrations/sqlite/*.sql`). A baseline is the file whose name ends in
 * `_baseline`. Upstream reads `pg` and `mysql` too; the fork is D1 only.
 */
export function readMigrationFiles(plugin) {
	const directory = join(plugin.directory, "migrations", "sqlite");
	const files = existsSync(directory) ? readdirSync(directory).filter((name) => name.endsWith(".sql")).sort() : [];
	return {
		sqlite: files.map((file) => ({
			name: file.replace(/\.sql$/, ""),
			...(/_baseline\.sql$/.test(file) ? { baseline: true } : {}),
			statements: readFileSync(join(directory, file), "utf8").split(BREAKPOINT).map((part) => part.trim()).filter(Boolean),
		})),
	};
}

/** A plugin that owns tables ships a baseline first; one that owns none ships no migrations. */
export function checkMigrationFiles(plugin, files) {
	if (!plugin.tables?.length) {
		if (files.sqlite.length) throw new Error(`Plugin ${plugin.id} has migration files but lists no tables`);
		return;
	}
	if (!files.sqlite.length || !files.sqlite[0].baseline) throw new Error(`App ${plugin.id} owns tables but has no 0000_baseline.sql in migrations/sqlite`);
}

const identifier = (id) => id.replace(/-(\w)/g, (_, letter) => letter.toUpperCase()).replace(/^\w/, (letter) => `plugin${letter.toUpperCase()}`);

/**
 * The address of each app's icon: `mailflare.app.icon` of its package.json, an https address or an image in the
 * package (`icon.png` when not given). Package images are copied to public/app-icons so the browser can load them.
 * Upstream's publishAppIcons, unchanged.
 */
export function publishAppIcons(root, catalog, warn = console.warn) {
	const output = join(root, "public", "app-icons");
	rmSync(output, { recursive: true, force: true });
	mkdirSync(output, { recursive: true });
	for (const plugin of catalog.filter((candidate) => candidate.app)) {
		const source = plugin.app.icon ?? "icon.png";
		if (source.startsWith("https://")) continue;
		const file = join(plugin.directory, source);
		let url = "/icon-96.png";
		if (!relative(plugin.directory, file).startsWith("..") && existsSync(file)) {
			url = `/app-icons/${plugin.id}${extname(file)}`;
			copyFileSync(file, join(root, "public", url));
		} else if (plugin.app.menu || plugin.app.icon) warn(`App ${plugin.id} has no icon at "${source}"; it shows the default one`);
		plugin.app = { ...plugin.app, icon: url };
	}
}

/** Writes `server/generated/plugins/`: the definitions of the plugins in the build and the catalog of every plugin. */
export async function writeGenerated(root = defaultRoot) {
	const { catalog, ids, selected, entry, preset, coreVersion } = resolvePlugins({ root });
	for (const plugin of selected) await guardImports(root, plugin);
	const migrationFiles = new Map(catalog.map((plugin) => [plugin.id, readMigrationFiles(plugin)]));
	for (const plugin of catalog) checkMigrationFiles(plugin, migrationFiles.get(plugin.id));
	publishAppIcons(root, catalog);
	const output = join(root, "server", "generated", "plugins");
	mkdirSync(output, { recursive: true });
	writeFileSync(join(output, "generated.ts"), `// Written by scripts/resolve-plugins.mjs. Server only.
import type { PluginDefinition } from "@mailflare/plugin-sdk";
${selected.map((plugin) => `import ${identifier(plugin.id)} from "${plugin.package}";\n`).join("")}
export const plugins: PluginDefinition[] = [${selected.map((plugin) => identifier(plugin.id)).join(", ")}];
`);
	const available = catalog.map(({ directory, sends, id, tables, files, isolated, sdk, cleanupBlocked, dataRemoval, name, description, version, kind, legacy, required, requires, uses, mailflare, capabilities, driver, app, oldNames }) => {
		const requiresMap = dependencyMap(requires, `${id} requires`);
		const usesMap = dependencyMap(uses, `${id} uses`);
		return {
			...(driver ? { driver } : {}),
			...(app ? { app } : {}),
			...(sends ? { sends: true } : {}),
			...(tables?.length ? { tables } : {}),
			...(files?.length ? { files } : {}),
			...(isolated ? { isolated: true } : {}),
			...(sdk ? { sdk } : {}),
			...(cleanupBlocked ? { cleanupBlocked } : {}),
			...(dataRemoval ? { dataRemoval } : {}),
			...(oldNames?.length ? { oldNames } : {}),
			package: relative(join(root, "packages"), directory),
			id,
			name,
			description: description ?? null,
			version,
			kind: kind ?? "feature",
			legacy: !!legacy,
			required: !!required,
			mailflare: mailflare ?? null,
			requires: Object.keys(requiresMap),
			requiresRanges: requiresMap,
			uses: Object.keys(usesMap),
			usesRanges: usesMap,
			capabilities: capabilities ?? [],
		};
	});
	const video = selected.filter((plugin) => plugin.videoProvider);
	writeFileSync(join(output, "generated-video.ts"), `// Written by scripts/resolve-plugins.mjs. Video providers for the Calls app. Server only.
import type { VideoProvider } from "@mailflare/plugin-sdk/video";
${video.map((plugin) => `import ${identifier(plugin.id)} from "${plugin.package}/video";\n`).join("")}
export const videoProviders: VideoProvider[] = [${video.map((plugin) => identifier(plugin.id)).join(", ")}];
`);
	// The plugin migrations ledger (server/lib/plugins/migrations.ts) runs these for the apps in the build.
	const migrationPlugins = selected.filter((plugin) => plugin.tables?.length).map((plugin) => ({ id: plugin.id, tables: plugin.tables, migrations: migrationFiles.get(plugin.id) }));
	writeFileSync(join(output, "generated-migrations.json"), `${JSON.stringify({ plugins: migrationPlugins }, null, "\t")}\n`);
	const buildId = createHash("sha256").update(JSON.stringify([coreVersion, ids, available.map((plugin) => [plugin.id, plugin.version])])).digest("hex").slice(0, 16);
	writeFileSync(join(output, "catalog.json"), `${JSON.stringify({ buildId, coreVersion, organization: PLUGIN_ORGANIZATION, preset, entry, included: ids, available }, null, "\t")}\n`);
	console.log(`Plugins in this build: ${ids.join(", ") || "none"}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	writeGenerated().catch((error) => {
		console.error(error.message);
		process.exit(1);
	});
}

#!/usr/bin/env node
// Helper for porting upstream commits onto the Nuxt port. Upstream is Mailflare's core repository
// (coworkinc/mailflare, formerly hieunc229/mailflare) plus, since 0.7.0, one repository per plugin
// (coworkinc/plugin-<id>), whose files are this fork's packages/plugin-<id>.
//
//   node scripts/upstream/port.mjs status [<source>]          what is unported, sorted into what the script can
//                                                              carry across and what needs porting by hand
//   node scripts/upstream/port.mjs apply [<source>] [<sha>]    carry the server side across, up to <sha> (default:
//                                                              the source's main), with a three-way merge
//   node scripts/upstream/port.mjs mark [<source>] <sha>       record <sha> as the source's last ported commit
//
// <source> is `core` (the default) or a plugin id such as `app-email`; `status all` covers every source.
// The last ported commits are the `<!-- upstream-ported: <sha> -->` (core) and
// `<!-- plugin-ported: <id> <sha> -->` markers in docs/PORTING.md. For core, `apply`
// maps upstream paths onto this tree (src/lib -> server/lib, src/app/api -> server/handlers/api,
// drizzle/migrations -> server/db/migrations/sqlite, tests -> tests/unit, ...), skips files the fork
// deleted on purpose, rewrites `@/` and `next/*` imports to the #lib/#db/#handlers aliases, converts
// new or changed tests to vitest, and regenerates the migration bundle and route stubs. Conflicts are
// left as conflict markers for a person (or Claude) to resolve. The UI (React under src/app and
// src/components) is never applied: it is listed for porting to Vue by hand.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const UPSTREAM_URL = "https://github.com/coworkinc/mailflare.git";
const PLUGIN_URL = (id) => `https://github.com/coworkinc/plugin-${id}.git`;
const PORTING = "docs/PORTING.md";
const MARKER = /<!-- upstream-ported: ([0-9a-f]{40}) -->/;
const PLUGIN_MARKER = /<!-- plugin-ported: ([a-z0-9-]+) ([0-9a-f]{40}) -->/g;

/**
 * Plugin repositories followed, by upstream id, with the package that holds them here when its name differs.
 * Upstream plugins for other hosts, databases and mail providers are not followed (CLAUDE.md: Cloudflare only).
 */
const PLUGIN_PACKAGES = {};
const packageOf = (id) => PLUGIN_PACKAGES[id] ?? `packages/plugin-${id}/`;

/** Upstream path prefix -> this repository's. Order matters: the first match wins. */
const PATH_MAP = [
	["src/lib/", "server/lib/"],
	["src/db/", "server/db/"],
	["src/app/api/", "server/handlers/api/"],
	["src/app/jmap/", "server/handlers/jmap/"],
	["src/app/mcp/", "server/handlers/mcp/"],
	["src/app/.well-known/", "server/handlers/well-known/"],
	["drizzle/migrations/", "server/db/migrations/sqlite/"],
	["tests/", "tests/unit/"],
	["public/", "public/"],
	// Apps and plugins (upstream 0.6.0): the packages keep upstream's layout, app packages are also Nuxt layers.
	["packages/", "packages/"],
	// 0.7.0 moved the SDK into core; here it stays a workspace package.
	["src/plugins/sdk/host-surface.json", "packages/plugin-sdk/host-surface.json"],
	["src/plugins/sdk/", "packages/plugin-sdk/src/"],
	["src/plugins/", "server/generated/plugins/"],
	["scripts/resolve-plugins-utils.mjs", "scripts/resolve-plugins-utils.mjs"],
];

/**
 * Upstream migrations the fork already has under another name, because Drizzle Kit generated them here
 * (Matt's rule: migrations are generated, not copied). Their schema changes are in server/db/schema already.
 */
const PORTED_AS = {
	"drizzle/migrations/0120_add_plugins.sql": "server/db/migrations/sqlite/20261213212035_add_plugins",
	"drizzle/migrations/0121_add_meeting_links.sql": "server/db/migrations/sqlite/20261213212041_add_meeting_links",
};

/** Upstream paths that are not ported at all (dropped features, other dialects, generated files). */
const IGNORED = [
	/^drizzle\/migrations-(pg|mysql)\//,
	// Drizzle Kit 0.x metadata; this fork is on Drizzle Kit 1.0, whose snapshot lives in the folder.
	/^drizzle\/migrations\/meta\//,
	/^server\/runtime\//,
	/^deploy\//,
	/^docker|^Dockerfile|^\.dockerignore/,
	/^src\/lib\/migrations\/bundle(-[a-z]+)?\.json$/,
	/^tests\/e2e\//,
	/^(package(-lock)?\.json|bun\.lockb?|tsconfig\.json|next\.config\.|vite\.config\.|wrangler\.|\.github\/)/,
	// Plugins for other hosts, databases and mail providers (CLAUDE.md: Cloudflare only).
	/^packages\/plugin-(db-(?!d1\/)[^/]+|email-(resend|ses|smtp|imap)|calls-jitsi)\//,
	// Other dialects of a plugin's migrations, and generated files: the SDK host facades and the resolver's output.
	/^packages\/[^/]+\/migrations\/(pg|mysql)\//,
	/^packages\/plugin-sdk\/src\/host\//, /^src\/plugins\/sdk\/host\//,
	/^src\/plugins\/(generated[^/]*|catalog\.json)$/,
	// Plugins downloaded from GitHub at build time: the fork builds only its own packages.
	/^(external\/|scripts\/fetch-plugins)/,
	// React and Docker-only parts of the plugin SDK (`./ui`, `./aws`), and mail connectors until Email moves.
	/^(packages\/plugin-sdk\/src|src\/plugins\/sdk)\/(ui(-types\.d)?\.ts|aws\.ts)$/,
	// Upstream's notes, agent skills and changelog.
	/^(implementations|skills|changelog|screenshots)\//, /^(AGENTS|README)\.md$/, /^\.claude\//,
];

/** Upstream paths whose changes need a hand port: the React UI and the Worker entry. */
const MANUAL = [
	/^src\/app\/(?!api\/|jmap\/|mcp\/|\.well-known\/)/, /^src\/(components|hooks)\//, /^worker(-utils)?\.ts$/, /^env\.d\.ts$/,
	// Screens of the apps and plugins (React; Vue under each layer's app/ here), and the manifests, which differ on purpose
	// (workspace dependencies, table claims arrive with each app's phase).
	/^packages\/[^/]+\/src\/.*\.tsx$/, /^packages\/[^/]+\/package\.json$/, /^src\/plugins\/(?!sdk\/)/, /^src\/plugins\/sdk\/package\.json$/,
	// The fork's own resolver, SDK host generator and plugin list (in-repo packages only, layers, aliases).
	/^scripts\/(resolve-plugins|generate-sdk-host)\.mjs$/, /^mailflare\.config\.json$/,
];

function gitRaw(...args) {
	return execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
}

function git(...args) {
	return gitRaw(...args).trimEnd();
}

/** A plugin repository's files map onto its package; its tests join the fork's. */
const PLUGIN_IGNORED = [/^migrations\/(pg|mysql)\//, /^(LICENSE|README\.md|changelog\/|screenshots\/|\.github\/|\.gitignore)/];
const PLUGIN_MANUAL = [/^src\/.*\.tsx$/, /^package\.json$/];

function source(name = "core") {
	if (name === "core") return { name, url: UPSTREAM_URL, ignored: IGNORED, manual: MANUAL, map: mapCorePath };
	const root = packageOf(name);
	return {
		name, url: PLUGIN_URL(name), ignored: PLUGIN_IGNORED, manual: PLUGIN_MANUAL,
		map: (path) => (path.startsWith("tests/") ? `tests/unit/${path.slice("tests/".length)}` : root + path),
	};
}

function pluginMarkers() {
	return [...readFileSync(PORTING, "utf8").matchAll(PLUGIN_MARKER)].map((match) => ({ id: match[1], sha: match[2] }));
}

function lastPorted(src) {
	if (src.name === "core") {
		const match = MARKER.exec(readFileSync(PORTING, "utf8"));
		if (!match) throw new Error(`No <!-- upstream-ported: <sha> --> marker in ${PORTING}`);
		return match[1];
	}
	const marker = pluginMarkers().find((item) => item.id === src.name);
	if (!marker) throw new Error(`No <!-- plugin-ported: ${src.name} <sha> --> marker in ${PORTING}`);
	return marker.sha;
}

function fetchSource(src) {
	if (src.name === "core") {
		// The fork's `upstream` branch is kept in step by .github/workflows/sync-upstream.yml; the original
		// repository is fetched too so a run never waits on that workflow.
		try { git("fetch", "--quiet", "origin", "upstream"); } catch { /* offline or no branch: use what is there */ }
	}
	try {
		git("fetch", "--quiet", "--no-tags", src.url, "main");
		return git("rev-parse", "FETCH_HEAD");
	} catch (error) {
		if (src.name === "core") return git("rev-parse", "origin/upstream");
		throw error;
	}
}

function mapCorePath(path) {
	// Upstream's flat Drizzle Kit 0.x migrations become Drizzle Kit 1.0 folders here.
	const migration = /^drizzle\/migrations\/([^/]+)\.sql$/.exec(path);
	if (migration) return `server/db/migrations/sqlite/${migration[1]}/migration.sql`;
	for (const [from, to] of PATH_MAP) if (path.startsWith(from)) return to + path.slice(from.length);
	return null;
}

function classify(src, from, to) {
	const rows = git("diff", "--name-status", "--no-renames", from, to).split("\n").filter(Boolean);
	const result = { auto: [], manual: [], ignored: [], unmapped: [], dropped: [] };
	for (const row of rows) {
		const [status, path] = row.split("\t");
		if (src.name === "core" && PORTED_AS[path]) result.ignored.push(`${status} ${path} (ported as ${PORTED_AS[path]})`);
		// 0.7.0 moved every package to its own repository: the fork keeps them, and follows those repositories.
		else if (src.name === "core" && status === "D" && path.startsWith("packages/")) result.ignored.push(`${status} ${path} (moved to its own repository)`);
		else if (src.ignored.some((pattern) => pattern.test(path))) result.ignored.push(`${status} ${path}`);
		else if (src.manual.some((pattern) => pattern.test(path))) result.manual.push(`${status} ${path}`);
		else {
			const target = src.map(path);
			if (!target) result.unmapped.push(`${status} ${path}`);
			// A file the fork deleted on purpose stays deleted.
			else if (status !== "A" && !existsSync(target)) result.dropped.push(`${status} ${path}`);
			else result.auto.push({ status, path, target });
		}
	}
	return result;
}

function status(name) {
	if (name === "all") {
		for (const id of ["core", ...pluginMarkers().map((item) => item.id)]) {
			console.log(`\n=== ${id} ===`);
			status(id);
		}
		console.log(`\nUpstream plugins not followed here: compare https://github.com/orgs/coworkinc/repositories with the markers in ${PORTING}.`);
		return;
	}
	const src = source(name);
	const from = lastPorted(src);
	const to = fetchSource(src);
	const log = git("log", "--reverse", "--format=%h %ad %s", "--date=short", `${from}..${to}`);
	console.log(`Last ported: ${from.slice(0, 7)}   ${src.name === "core" ? "upstream" : `plugin-${src.name}`} main: ${to.slice(0, 7)}`);
	if (!log) {
		console.log("Nothing to port.");
		return;
	}
	console.log(`\nUnported commits:\n${log}`);
	const result = classify(src, from, to);
	console.log(`\nCarried across by \`apply\` (${result.auto.length}):`);
	for (const item of result.auto) console.log(`  ${item.status} ${item.path} -> ${item.target}`);
	if (deleted.length) console.log(`\nDeleted, as upstream did (check for fork-only code first):\n${deleted.map((item) => `  ${item.target}`).join("\n")}`);
	console.log(`\nPort by hand (${result.manual.length}):\n${result.manual.map((line) => `  ${line}`).join("\n")}`);
	if (result.dropped.length) console.log(`\nSkipped, deleted in the fork (${result.dropped.length}):\n${result.dropped.map((line) => `  ${line}`).join("\n")}`);
	if (result.unmapped.length) console.log(`\nNo mapping, decide by hand (${result.unmapped.length}):\n${result.unmapped.map((line) => `  ${line}`).join("\n")}`);
	if (result.ignored.length) console.log(`\nIgnored (${result.ignored.length}):\n${result.ignored.map((line) => `  ${line}`).join("\n")}`);
}

function rewriteImports(file) {
	if (!/\.(ts|mts|js|mjs|vue)$/.test(file) || file.startsWith("tests/") || !existsSync(file)) return;
	const before = readFileSync(file, "utf8");
	const after = before
		.replace(/(["'])@\/db(["'/])/g, "$1#db$2")
		.replace(/(["'])@\/lib\//g, "$1#lib/")
		.replace(/(["'])@\/app\/api\//g, "$1#handlers/api/")
		.replace(/(["'])@\/plugins\//g, "$1#plugins/")
		// Upstream's plugins live in extensions/ (0.7.1); the fork keeps them in packages/.
		.replace(/\bextensions\/(plugin-[\w-]+)/g, "packages/$1")
		// Packages reach upstream's src/ by relative path; here the server code is under server/.
		.replace(/(["'](?:\.\.\/)+)src\/(lib|db)\//g, "$1server/$2/")
		// Packages keep upstream's `next/server` and `next/headers`: nuxt.config.ts and vitest alias them to the shim,
		// and an isolated app may not import `#lib`.
		.replace(/"next\/(server|headers)"/g, file.startsWith("packages/") ? '"next/$1"' : '"#lib/http/next-compat"');
	if (after !== before) writeFileSync(file, after);
}

function apply(name, target) {
	const src = source(name);
	const from = lastPorted(src);
	const head = fetchSource(src);
	const to = target ? git("rev-parse", target) : head;
	const result = classify(src, from, to);
	if (result.auto.length === 0) {
		console.log("No server-side changes to carry across.");
		return;
	}
	// A file upstream deletes is removed outright: a fork copy that differs from upstream's would fail the whole patch.
	const deleted = result.auto.filter((item) => item.status === "D");
	for (const item of deleted) git("rm", "-q", "--", item.target);
	const paths = result.auto.filter((item) => item.status !== "D").map((item) => item.path);
	// Untrimmed: a hunk can end in a context line that is a single space.
	let patch = paths.length ? gitRaw("diff", "--binary", "--full-index", "--no-renames", from, to, "--", ...paths) : "";
	// Rewrite the paths on the header lines only; hunks stay as they are.
	patch = patch.split("\n").map((line) => {
		if (!/^(diff --git|--- |\+\+\+ )/.test(line)) return line;
		return line.replace(/(a\/|b\/)(\S+)/g, (whole, side, path) => side + (src.map(path) ?? path));
	}).join("\n");
	const dir = mkdtempSync(join(tmpdir(), "mailflare-upstream-"));
	const file = join(dir, "server.patch");
	writeFileSync(file, patch);
	let conflicts = "";
	if (patch) try {
		execFileSync("git", ["apply", "--3way", "--index", file], { stdio: ["ignore", "inherit", "inherit"] });
	} catch {
		conflicts = git("diff", "--name-only", "--diff-filter=U");
		if (!conflicts) throw new Error("git apply failed without leaving conflicts; see the output above");
	}
	const touched = result.auto.filter((item) => item.status !== "D").map((item) => item.target);
	for (const path of touched) rewriteImports(path);
	const tests = touched.filter((path) => /^tests\/unit\/[^/]+\.test\.mjs$/.test(path) && existsSync(path));
	if (tests.length) execFileSync("node", ["scripts/upstream/port-test.mjs", ...tests], { stdio: "inherit" });
	execFileSync("bun", ["run", "prepare:gen"], { stdio: "inherit" });
	console.log(`\nCarried ${touched.length} file(s) across from ${from.slice(0, 7)}..${to.slice(0, 7)}.`);
	if (conflicts) console.log(`\nResolve the conflict markers in:\n${conflicts.split("\n").map((line) => `  ${line}`).join("\n")}\nMost are import lines: keep upstream's side, with #lib/#db aliases.`);
	console.log(`\nPort by hand (${result.manual.length}):\n${result.manual.map((line) => `  ${line}`).join("\n")}`);
	if (result.unmapped.length) console.log(`\nNo mapping, decide by hand:\n${result.unmapped.map((line) => `  ${line}`).join("\n")}`);
	console.log(`\nWhen done: node scripts/upstream/port.mjs mark ${src.name} ${to}`);
}

function mark(name, sha) {
	if (!/^[0-9a-f]{7,40}$/.test(sha ?? "")) throw new Error("mark needs a commit sha");
	const src = source(name);
	try { git("cat-file", "-e", `${sha}^{commit}`); } catch { fetchSource(src); }
	const full = git("rev-parse", `${sha}^{commit}`);
	const text = readFileSync(PORTING, "utf8");
	if (src.name !== "core") {
		const marker = new RegExp(`<!-- plugin-ported: ${src.name} [0-9a-f]{40} -->`);
		if (!marker.test(text)) throw new Error(`No plugin-ported marker for ${src.name} in ${PORTING}; add one under "Following upstream"`);
		writeFileSync(PORTING, text.replace(marker, `<!-- plugin-ported: ${src.name} ${full} -->`));
		console.log(`Recorded ${full.slice(0, 7)} as the last ported commit of plugin-${src.name} in ${PORTING}.`);
		return;
	}
	if (!MARKER.test(text)) throw new Error(`No marker in ${PORTING}`);
	const subject = git("log", "-1", "--format=%s (%ad)", "--date=short", full);
	writeFileSync(PORTING, text
		.replace(MARKER, `<!-- upstream-ported: ${full} -->`)
		.replace(/(Last ported upstream commit: )`[0-9a-f]{7,40}`[^\n]*/, `$1\`${full.slice(0, 7)}\` ${subject.replace(/\$/g, "$$$$")}`));
	console.log(`Recorded ${full.slice(0, 7)} as the last ported upstream commit in ${PORTING}.`);
}

// `status`, `apply` and `mark` take an optional source first: `core` or a plugin id.
const [command, ...rest] = process.argv.slice(2);
const isSha = (value) => /^[0-9a-f]{7,40}$/.test(value ?? "");
const [name, argument] = rest.length >= 2 || (rest.length === 1 && !isSha(rest[0])) ? rest : ["core", rest[0]];
if (command === "status") status(name);
else if (command === "apply") apply(name, argument);
else if (command === "mark") mark(name, argument);
else {
	console.error("Usage: node scripts/upstream/port.mjs status [core|<plugin id>|all] | apply [core|<plugin id>] [<sha>] | mark [core|<plugin id>] <sha>");
	process.exit(1);
}

// Ported from upstream's tests/contacts-imported-details.test.mjs against app/components/contacts/ImportedDetails.vue,
// compiled with vue/compiler-sfc and rendered to HTML with Vue's server renderer.
import assert from "node:assert/strict";
import { afterAll as after, test } from "vitest";
import { bundleAppModule, installVueAutoImports, vuePlugin } from "./helpers/app-module.mjs";

const url = await bundleAppModule({
	name: "contact-imported-details",
	contents: `
		export { default as ImportedDetails } from "./app/components/contacts/ImportedDetails.vue";
		export * as vue from "vue";
		export { renderToString } from "vue/server-renderer";
		export { defaultTranslator } from "#lib/i18n/utils";
	`,
	plugins: [vuePlugin],
});
const { ImportedDetails, vue, renderToString, defaultTranslator } = await import(url);
const removeAutoImports = installVueAutoImports(vue);
globalThis.useLanguage = () => ({ t: defaultTranslator, locale: vue.ref("en") });
after(() => { removeAutoImports(); delete globalThis.useLanguage; });

// Vue marks fragments and v-if branches with comments; drop them so the markup reads like upstream's.
const render = async (details, address = "jane@example.com") => (await renderToString(vue.createSSRApp(ImportedDetails, { details, address }))).replace(/<!--[\s\S]*?-->/g, "");

test("nothing imported renders nothing", async () => {
	assert.equal(await render(undefined), "");
	assert.equal(await render({}), "");
	assert.equal(await render({ emails: ["jane@example.com"] }), "");
});

test("imported details render as labelled plain-text rows", async () => {
	const html = await render({
		emails: ["jane@example.com", "j@work.co"], organization: "Acme", title: "CEO", birthday: "--05-01",
		phones: [{ type: "cell", value: "+1 555 0100" }], addresses: [{ type: "home", formatted: "1 Main St" }], note: "line one\nline two",
	});
	for (const text of ["<dl", "Organization", "Acme · CEO", "Birthday", "May 1", "Phone", "+1 555 0100", "cell", "Other addresses", "j@work.co", "Address", "1 Main St", "Note", "line one\nline two"]) assert.ok(html.includes(text), text);
	assert.ok(!html.includes(">jane@example.com<"), "the contact's own address is not repeated");
	assert.ok(!html.includes("<a "), "no links are made from imported text");
});

test("imported text is escaped, never markup", async () => {
	const html = await render({ organization: "<img src=x onerror=alert(1)>", note: "<script>alert(1)</script>", phones: [{ type: "<b>", value: "javascript:alert(1)" }] });
	assert.ok(!html.includes("<img"));
	assert.ok(!html.includes("<script"));
	assert.ok(!html.includes("<b>"));
	assert.ok(html.includes("&lt;script&gt;"));
	assert.ok(!html.includes("href"));
});

test("the list is valid: every group inside <dl> is a div holding only dt and dd, including the wide note row", async () => {
	const html = await render({ organization: "Acme", phones: [{ type: "", value: "1" }], note: "n" });
	assert.ok(!/<div[^>]*><div/.test(html), "no div directly inside a div");
	assert.equal((html.match(/<dt/g) ?? []).length, 3);
	assert.equal((html.match(/<div/g) ?? []).length, 3);
	assert.match(html, /<div class="[^"]*sm:col-span-2[^"]*"><dt/);
});

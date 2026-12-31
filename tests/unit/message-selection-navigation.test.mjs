// Ported from legacy/tests/message-selection-navigation.test.mjs against
// packages/plugin-app-email/app/components/messages/SplitLayout.vue. Upstream rendered the whole inbox in React; here the real
// split layout is compiled and mounted in jsdom, and the list (MessagesFolderPage), the routed page
// (NuxtPage) and the reader's bulk bar are small stubs that read and write the list state the layout
// provides. What is under test is the layout's part: selection and page live above the routed page,
// survive opening a message, and the bulk bar shows only beside a visible split list.
import assert from "node:assert/strict";
import { afterAll, onTestFinished, test } from "vitest";
import { bundleAppModule, installDom, installVueAutoImports, vuePlugin } from "./helpers/app-module.mjs";

const { cleanup: cleanupDom } = await installDom("https://mail.example/inbox");
const storage = new Map();
globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) };
globalThis.sessionStorage = globalThis.localStorage;

const mocks = new Map([
	["~/composables/messages/useConversationView", "import { ref } from 'vue'; export function useConversationView() { return [ref(true), () => {}]; }"],
	["~/composables/messages/useReadingLayout", "import { ref } from 'vue'; export function useReadingLayout() { return [ref(globalThis.__testTwoColumn === false ? 'rows' : 'columns'), () => {}]; }"],
	["@vueuse/core", "import { ref } from 'vue'; export function useMediaQuery() { return ref(globalThis.__testIsDesktop !== false); } export function useElementSize() { return { width: ref(1200), height: ref(800) }; } export function useLocalStorage(_key, initial) { return ref(initial); }"],
]);
const url = await bundleAppModule({
	name: "message-selection",
	contents: `
		export { default as SplitLayout } from "./packages/plugin-app-email/app/components/messages/SplitLayout.vue";
		export { useMessageListState, useMessageDetailNavigationContext } from "./app/composables/messages/useMessageListContext.ts";
		export * as vue from "vue";
	`,
	plugins: [{
		name: "message-selection-mocks",
		setup(builder) {
			builder.onResolve({ filter: /^(~\/composables\/messages\/use(ConversationView|ReadingLayout)|@vueuse\/core)$/ }, args => ({ path: args.path, namespace: "selection-mock" }));
			builder.onLoad({ filter: /.*/, namespace: "selection-mock" }, args => ({ contents: mocks.get(args.path), loader: "js", resolveDir: process.cwd() }));
		},
	}, vuePlugin],
});
// useMessageListContext builds a computed at load, so the auto-imports go in before the bundle loads.
const removeAutoImports = installVueAutoImports(await import("vue"));
const { SplitLayout, useMessageListState, useMessageDetailNavigationContext, vue } = await import(url);
assert.equal(vue.ref, globalThis.ref, "the test and the bundle share one Vue");
const { createApp, defineComponent, h, nextTick, reactive, ref } = vue;

const route = reactive({ path: "/inbox", params: {} });
function navigate(path) {
	route.path = path;
	route.params = path.startsWith("/inbox/") ? { messageId: path.slice("/inbox/".length) } : {};
}
Object.assign(globalThis, {
	useRoute: () => route,
	useLanguage: () => ({ t: (key, vars) => (vars && vars.count !== undefined ? `${key}:${vars.count}` : key) }),
	useMailSearch: () => ({ query: ref("") }),
	useSelectedMailbox: () => ({ selectedMailbox: ref({ id: "mb1" }), isLoading: ref(false) }),
	authFetch: async () => Response.json({ messages: [], hasNewer: false, hasOlder: false }),
});
afterAll(() => {
	removeAutoImports();
	for (const name of ["useRoute", "useLanguage", "useMailSearch", "useSelectedMailbox", "authFetch", "localStorage", "sessionStorage", "__testIsDesktop", "__testTwoColumn"]) delete globalThis[name];
	cleanupDom();
});

const PAGE_SIZE = 25;
const inbox = Array.from({ length: 30 }, (_, index) => ({ id: `m${index + 1}`, read: false }));

// The list: a header checkbox, one checkbox per row on the current page, and paging.
const FolderPage = defineComponent({
	setup() {
		const state = useMessageListState();
		return () => {
			const page = inbox.slice(state.offset.value, state.offset.value + PAGE_SIZE);
			const selected = new Set(state.selectedMessages.value.map(message => message.id));
			return h("div", { "data-testid": "message-list", role: "list" }, [
				h("input", { type: "checkbox", "aria-label": "list.selectAll" }),
				...page.map(message => h("input", {
					type: "checkbox",
					checked: selected.has(message.id),
					onClick: () => {
						state.selectedMessages.value = selected.has(message.id)
							? state.selectedMessages.value.filter(item => item.id !== message.id)
							: [...state.selectedMessages.value, message];
					},
				})),
				h("button", { type: "button", "aria-label": "list.nextPage", onClick: () => { state.offset.value += PAGE_SIZE; } }),
			]);
		};
	},
});

// The routed page: the folder's index renders nothing (the layout owns the list), a message renders the reader.
const NuxtPage = defineComponent({
	setup() {
		return () => {
			const messageId = route.params.messageId;
			if (!messageId) return h("span", { hidden: true });
			return h("div", { "data-testid": "message-detail", "data-message-id": messageId }, "Message detail");
		};
	},
});

// The split view's empty pane: with a selection it is the bulk action bar, which takes the reader's place.
const EmptyPane = defineComponent({
	props: { selectedMessages: { type: Array, default: undefined }, folder: String, bulkFolder: String },
	emits: ["clear-selection"],
	setup(props, { emit }) {
		return () => props.selectedMessages
			? h("div", { role: "region" }, [
				`common.selectedCount:${props.selectedMessages.length}`,
				h("button", { type: "button", "aria-label": "common.clearSelection", onClick: () => emit("clear-selection") }),
			])
			: h("div", { "data-testid": "empty-pane" });
	},
});

async function renderInbox({ desktop = true, twoColumnReading = true } = {}) {
	globalThis.__testIsDesktop = desktop;
	globalThis.__testTwoColumn = twoColumnReading;
	navigate("/inbox");
	const container = document.createElement("div");
	document.body.appendChild(container);
	const app = createApp({ render: () => h(SplitLayout, { config: { folder: "inbox", hrefPrefix: "/inbox", title: "Inbox" } }) });
	app.component("MessagesFolderPage", FolderPage);
	app.component("NuxtPage", NuxtPage);
	app.component("MessagesEmptyPane", EmptyPane);
	app.mount(container);
	onTestFinished(() => {
		app.unmount();
		container.remove();
	});
	await nextTick();
	return container;
}

const checkedBoxes = container => Array.from(container.querySelectorAll('input[type="checkbox"]')).filter(input => input.checked);

async function act(callback) {
	callback();
	await nextTick();
	await new Promise(resolve => setImmediate(resolve));
	await nextTick();
}

test("opening a message keeps the selection made while no message was open", async () => {
	const container = await renderInbox();
	await act(() => container.querySelectorAll('input[type="checkbox"]')[1].click());
	assert.equal(checkedBoxes(container).length, 1, "the row is selected before opening a message");

	await act(() => navigate("/inbox/m1"));
	assert.equal(checkedBoxes(container).length, 1, "the sidebar list keeps the selected row");
	const detail = () => container.querySelector('[data-testid="message-detail"]');
	assert.ok(detail(), "the focused message stays mounted");
	assert.equal(detail().parentElement.style.display, "none", "the selection takes the reader's place");
	assert.match(container.textContent, /common\.selectedCount:1/, "the bulk action bar reports one selected message");

	const clearSelection = container.querySelector('button[aria-label="common.clearSelection"]');
	assert.ok(clearSelection, "the bulk action bar offers a way to clear the selection");
	await act(() => clearSelection.click());
	assert.ok(detail(), "clearing the selection keeps the message");
	assert.notEqual(detail().parentElement.style.display, "none", "the message is shown again once the selection is cleared");
	assert.equal(checkedBoxes(container).length, 0, "clearing the selection unchecks the sidebar row");
	assert.doesNotMatch(container.textContent, /common\.selectedCount:1/, "the bulk action bar disappears");
});

test("opening a message keeps the selection on a page other than the first", async () => {
	const container = await renderInbox();
	const nextPage = container.querySelector('button[aria-label="list.nextPage"]');
	assert.ok(nextPage, "the first page has a next-page button");
	await act(() => nextPage.click());

	await act(() => container.querySelectorAll('input[type="checkbox"]')[1].click());
	assert.equal(checkedBoxes(container).length, 1, "a row on the second page is selected");

	await act(() => navigate("/inbox/m26"));
	assert.equal(checkedBoxes(container).length, 1, "the sidebar list stays on the same page and keeps the selected row");
	assert.ok(container.querySelector('[data-testid="message-detail"]'), "the focused message stays visible on the second page too");
});

test("the focused-message bulk bar stays in the split view", async () => {
	const container = await renderInbox({ desktop: false });
	await act(() => container.querySelectorAll('input[type="checkbox"]')[1].click());

	await act(() => navigate("/inbox/m1"));
	assert.ok(container.querySelector('[data-testid="message-detail"]'), "single-column reading still opens the message");
	assert.equal(container.querySelector('[data-testid="message-list"]').parentElement.style.display, "none", "single-column reading hides the list");
	assert.equal(container.querySelector('[role="region"]'), null, "the bulk bar is hidden without a visible split list");

	await act(() => navigate("/inbox"));
	assert.equal(checkedBoxes(container).length, 1, "the selection survives");
});

test("the folder list stays mounted while reading and after returning to the folder", async () => {
	const container = await renderInbox();

	const list = container.querySelector('[role="list"]');
	assert.ok(list, "the folder list is rendered by the layout");
	assert.ok(list.closest('[aria-hidden="true"]') === null, "the list is exposed while no message is open");

	await act(() => navigate("/inbox/m1"));

	assert.ok(container.querySelector('[role="list"]') === list, "opening a message does not remount the list");
	assert.ok(container.querySelector('[data-testid="message-detail"]'), "the message detail is shown");
	assert.ok(list.closest('[aria-hidden="true"]') === null, "the split list stays interactive");

	await act(() => navigate("/inbox"));

	assert.ok(container.querySelector('[role="list"]') === list, "returning to the folder does not remount the list");
	assert.ok(container.querySelector('[data-testid="message-detail"]') === null, "the message detail is closed");
});

test("a single-column reader keeps the list mounted but hidden", async () => {
	const container = await renderInbox({ desktop: true, twoColumnReading: false });

	const list = container.querySelector('[role="list"]');
	assert.ok(list, "the folder list is rendered by the layout");

	await act(() => navigate("/inbox/m1"));

	assert.ok(container.querySelector('[role="list"]') === list, "opening a message does not remount the list");
	assert.ok(list.closest('[aria-hidden="true"]'), "the hidden list is kept out of the accessibility tree");
	assert.ok(container.querySelector('[data-testid="message-detail"]'), "the message detail covers the reader");

	await act(() => navigate("/inbox"));

	assert.ok(container.querySelector('[role="list"]') === list, "returning to the folder keeps the same list");
	assert.ok(list.closest('[aria-hidden="true"]') === null, "the list is exposed again");
});

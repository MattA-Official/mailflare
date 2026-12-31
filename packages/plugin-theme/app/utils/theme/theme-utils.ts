// Ported from upstream's plugin-theme src/theme-utils.ts (0.1.1). The colors a user picked, their saved themes, and the
// stylesheet that applies them. Kept in this browser only. Fork change: the stylesheet sets Nuxt UI's tokens
// (--ui-*), which the fork's screens draw with, instead of upstream's Tailwind palettes; the defaults the pickers show
// are the fork's Flytower palette.

export type Mode = "light" | "dark";
export type ColorKey = "accent" | "button" | "background" | "panel" | "text" | "muted" | "line" | "danger" | "warning" | "success";
export type Colors = Partial<Record<ColorKey, string>>;
export type Theme = { id: string; name: string; light: Colors; dark: Colors };
/**
 * `selected` is the theme last picked; `light` and `dark` are what is applied, which may have been edited since.
 * `image` is the background picture as a data address; it is not part of a theme.
 */
export type State = { selected: string; light: Colors; dark: Colors; themes: Theme[]; image?: string };

/** What the pickers show while a color is left as Mailflare's own. `label` is a key in src/strings.json. */
export const COLOR_FIELDS: { key: ColorKey; label: string; light: string; dark: string }[] = [
	{ key: "accent", label: "color.accent", light: "#985511", dark: "#f2a93b" },
	{ key: "button", label: "color.button", light: "#985511", dark: "#f2a93b" },
	{ key: "background", label: "color.background", light: "#ffffff", dark: "#10151f" },
	{ key: "panel", label: "color.panel", light: "#f5f7fa", dark: "#1b2231" },
	{ key: "text", label: "color.text", light: "#2a3345", dark: "#e9edf3" },
	{ key: "muted", label: "color.muted", light: "#627390", dark: "#8292ab" },
	{ key: "line", label: "color.line", light: "#d3dae5", dark: "#2a3345" },
	{ key: "danger", label: "color.danger", light: "#c10007", dark: "#ff6467" },
	{ key: "warning", label: "color.warning", light: "#a65f00", dark: "#ffb900" },
	{ key: "success", label: "color.success", light: "#008236", dark: "#05df72" },
];

const preset = (id: string, name: string, accent: string, light: string, dark: string): Theme => ({ id, name, light: { accent, background: light }, dark: { accent, background: dark } });

export const PRESETS: Theme[] = [
	{ id: "default", name: "Default", light: {}, dark: {} },
	preset("red", "Red", "#f44336", "#fef6f5", "#2b2121"),
	preset("pink", "Pink", "#e91e63", "#fef4f7", "#2a1f24"),
	preset("purple", "Purple", "#9c27b0", "#faf4fb", "#261f29"),
	preset("deep-purple", "Deep purple", "#673ab7", "#f7f5fb", "#222129"),
	preset("indigo", "Indigo", "#3f51b5", "#f5f6fb", "#202229"),
	preset("blue", "Blue", "#2196f3", "#f4fafe", "#1e262d"),
	preset("light-blue", "Light blue", "#03a9f4", "#f2fbfe", "#1c272d"),
	preset("cyan", "Cyan", "#00bcd4", "#f2fcfd", "#1c282b"),
	preset("teal", "Teal", "#009688", "#f2faf9", "#1c2626"),
	preset("green", "Green", "#4caf50", "#f6fbf6", "#212823"),
	preset("light-green", "Light green", "#8bc34a", "#f9fcf6", "#252923"),
	preset("lime", "Lime", "#cddc39", "#fcfdf5", "#282a22"),
	preset("yellow", "Yellow", "#ffeb3b", "#fffef5", "#2c2b22"),
	preset("amber", "Amber", "#ffc107", "#fffcf3", "#2c291e"),
	preset("orange", "Orange", "#ff9800", "#fffaf2", "#2c261e"),
	preset("deep-orange", "Deep orange", "#ff5722", "#fff7f4", "#2c2220"),
];

export const DEFAULT_STATE: State = { selected: "default", light: {}, dark: {}, themes: [] };

const STORAGE_KEY = "coworkinc-theme-colors";
const BOOT_KEY = "mailflare-boot-css:theme";
const CHANGED_EVENT = "coworkinc:theme-colors-changed";

const isHex = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

/** Only a picture we encoded ourselves: it ends up inside a stylesheet too. */
const parseImage = (value: unknown) => (typeof value === "string" && /^data:image\/jpeg;base64,[a-z0-9+/]+=*$/i.test(value) ? value : undefined);

/** The saved text is not trusted: a color ends up inside a stylesheet. */
function parseColors(value: unknown): Colors {
	const colors: Colors = {};
	for (const { key } of COLOR_FIELDS) {
		const color = (value as Colors | undefined)?.[key];
		if (isHex(color)) colors[key] = color;
	}
	return colors;
}

export function parseState(text: string | null): State {
	try {
		const saved = JSON.parse(text ?? "") as Partial<State> & { set?: string };
		const themes = (Array.isArray(saved.themes) ? saved.themes : [])
			.filter((theme) => typeof theme?.id === "string" && typeof theme.name === "string")
			.map((theme) => ({ id: theme.id, name: theme.name, light: parseColors(theme.light), dark: parseColors(theme.dark) }));
		// The first version saved only the name of a color set.
		const old = PRESETS.find((theme) => theme.id === saved.set);
		if (old) return { selected: old.id, light: old.light, dark: old.dark, themes, image: parseImage(saved.image) };
		return { selected: typeof saved.selected === "string" ? saved.selected : "default", light: parseColors(saved.light), dark: parseColors(saved.dark), themes, image: parseImage(saved.image) };
	} catch {
		return DEFAULT_STATE;
	}
}

export const findTheme = (state: State, id: string): Theme | undefined => [...PRESETS, ...state.themes].find((theme) => theme.id === id);

const same = (a: Colors, b: Colors) => COLOR_FIELDS.every(({ key }) => a[key]?.toLowerCase() === b[key]?.toLowerCase());

/** Whether the applied colors differ from the selected theme, so switching away would lose them. */
export function isEdited(state: State): boolean {
	const theme = findTheme(state, state.selected);
	return !theme || !same(state.light, theme.light) || !same(state.dark, theme.dark);
}

export function readStored(): string | null {
	try {
		return localStorage.getItem(STORAGE_KEY);
	} catch {
		return null;
	}
}

/** Updates the style element core may already have made at page load, and the copy it makes it from. */
export function applyCss(css: string): void {
	let style = document.querySelector<HTMLStyleElement>('style[data-boot-css="theme"]');
	if (!style && css) {
		style = document.createElement("style");
		style.dataset.bootCss = "theme";
		document.head.appendChild(style);
	}
	if (style) style.textContent = css;
	try {
		if (css) localStorage.setItem(BOOT_KEY, css);
		else localStorage.removeItem(BOOT_KEY);
	} catch {
		// Private windows can refuse storage; the colors then apply to this page only.
	}
}

export function saveState(state: State): void {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
	} catch {
		// As above.
	}
	applyCss(themeCss(state));
	window.dispatchEvent(new Event(CHANGED_EVENT));
}

export function subscribeState(listener: () => void): () => void {
	window.addEventListener(CHANGED_EVENT, listener);
	window.addEventListener("storage", listener);
	return () => {
		window.removeEventListener(CHANGED_EVENT, listener);
		window.removeEventListener("storage", listener);
	};
}

const mix = (color: string, share: number, base: string) => `color-mix(in oklab, ${color} ${share}%, ${base})`;

/** Shade -> [share of the color, what it is mixed with], as upstream. Dark mode runs the other way round. */
const SHADES: Record<Mode, Record<number, [number, string]>> = {
	light: {
		50: [8, "white"], 100: [16, "white"], 200: [30, "white"], 300: [50, "white"], 400: [75, "white"], 500: [90, "white"],
		600: [100, "white"], 700: [85, "black"], 800: [70, "black"], 900: [55, "black"], 950: [35, "black"],
	},
	dark: {
		50: [25, "#10151f"], 100: [35, "#10151f"], 200: [55, "#10151f"], 300: [70, "#10151f"], 400: [80, "#10151f"], 500: [90, "white"],
		600: [65, "white"], 700: [50, "white"], 800: [35, "white"], 900: [20, "white"], 950: [10, "white"],
	},
};

const shades = (palette: string, color: string, mode: Mode) =>
	Object.entries(SHADES[mode]).map(([shade, [share, base]]) => `--ui-color-${palette}-${shade}:${mix(color, share, base)};`).join("");

/**
 * The fork's screens draw with Nuxt UI's tokens, so those are what get replaced: primary is the accent, --ui-bg the
 * page, --ui-bg-elevated/-muted the panels, --ui-text* the text, --ui-border* the lines. `html:not(.dark)` /
 * `html.dark` outrank the app's own rules on :root and .dark.
 */
function modeCss(colors: Colors, mode: Mode): string {
	const root = mode === "dark" ? "html.dark" : "html:not(.dark)";
	const { accent, button, background, panel, text, muted, line, danger, warning, success } = colors;
	const page = background ?? (mode === "dark" ? "#10151f" : "white");
	let vars = "";
	const rules: string[] = [];

	if (accent) {
		vars += shades("primary", accent, mode);
		vars += `--ui-primary:${mode === "dark" ? mix(accent, 65, "white") : accent};`;
	}
	const fill = button ?? accent;
	if (button && fill) {
		// Solid buttons draw with bg-primary; a separate button color applies to them only.
		const hover = mix(fill, 85, "black");
		rules.push(`${root} button.bg-primary,${root} a.bg-primary{background-color:${fill};}`, `${root} button.bg-primary:hover,${root} a.bg-primary:hover{background-color:${hover};}`);
	}
	if (background) vars += `--ui-bg:${background};`;
	if (panel) vars += `--ui-bg-elevated:${panel};--ui-bg-muted:${mix(panel, 60, page)};--ui-bg-accented:${mix(panel, 85, mode === "dark" ? "white" : "black")};`;
	if (text) vars += `--ui-text-highlighted:${text};--ui-text:${mix(text, 92, page)};--ui-text-toned:${mix(text, 82, page)};`;
	if (muted) vars += `--ui-text-muted:${muted};--ui-text-dimmed:${mix(muted, 70, page)};`;
	if (line) vars += `--ui-border:${line};--ui-border-muted:${mix(line, 50, page)};--ui-border-accented:${mix(line, 80, mode === "dark" ? "white" : "black")};`;
	for (const [palette, color] of [["error", danger], ["warning", warning], ["success", success]] as const) {
		if (!color) continue;
		vars += shades(palette, color, mode);
		vars += `--ui-${palette}:${mode === "dark" ? mix(color, 80, "white") : color};`;
	}
	return [vars && `${root}{${vars}}`, ...rules].filter(Boolean).join("\n");
}

/** The stylesheet for the applied colors, or "" for Mailflare's own. */
export function themeCss(state: State): string {
	return [modeCss(state.light, "light"), modeCss(state.dark, "dark"), imageCss(state.image)].filter(Boolean).join("\n");
}

/**
 * The picture goes on the body and the page color turns see-through over it. Dialogs, menus and slide-overs keep a
 * solid color, as they cover other content.
 */
function imageCss(image: string | undefined): string {
	if (!image) return "";
	return [
		`html body{background:var(--ui-bg) url("${image}") center/cover no-repeat fixed;}`,
		"html body #__nuxt{--ui-bg-solid:var(--ui-bg);}",
		"html body #__nuxt .bg-default{background-color:color-mix(in oklab, var(--ui-bg) 78%, transparent);}",
		"html body [role=dialog].bg-default,html body [role=menu].bg-default,html body [data-reka-popper-content-wrapper] .bg-default{background-color:var(--ui-bg);}",
	].join("\n");
}

const MAX_SIDE = 1920;

/** Shrinks a picked picture so it fits in the browser's storage. */
export async function readImage(file: File): Promise<string> {
	const bitmap = await createImageBitmap(file);
	const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.round(bitmap.width * scale);
	canvas.height = Math.round(bitmap.height * scale);
	canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	bitmap.close();
	return canvas.toDataURL("image/jpeg", 0.75);
}

/**
 * Self-contained HTML page for the Markdown preview.
 *
 * The emitted document has no external assets: CSS and JS are inlined so the
 * preview works fully offline. The page supports light/dark/system themes,
 * font-size adjustment, a table of contents with scroll spy, scroll progress,
 * code copy buttons, lightweight syntax highlighting, and live updates pushed
 * by the preview server over SSE.
 */
import type { TocItem } from "./render";
import { escapeHtml } from "./render";
import type { BgPref } from "./prefs";
import type { Lang } from "./page-i18n";
import { normalizeLang, STRINGS } from "./page-i18n";

/** Q&A entry handed to the page (answerHtml === null means still unanswered). */
export interface PageQaEntry {
	id: string;
	quote: string;
	question: string;
	answerHtml?: string | null;
	askedAt: number;
	answeredAt?: number | null;
	/** true = bottom chat message (quote === ""); absent/false = selection Q&A entry. */
	chat?: boolean;
}

export interface PageOptions {
	docId: string;
	title: string;
	/** Small subtitle shown under the title, typically the file name. */
	subtitle: string;
	/**
	 * Absolute working directory of the pi session that opened this preview. The topbar badge
	 * shows its last path segment only; the full path stays in title/aria-label. Omitted = the
	 * badge renders hidden (standalone renders) and a later SSE update may reveal it.
	 */
	sessionCwd?: string;
	bodyHtml: string;
	toc: TocItem[];
	/** SSE endpoint for live updates. */
	updateUrl: string;
	/** POST endpoint used by the close beacon. */
	closeUrl: string;
	/** Optional default theme from MD_PREVIEW_THEME; user-level persisted prefs override it server-side. */
	themeHint?: "system" | "light" | "dark";
	/** User-level persisted font scale (0.7–1.6) served from the prefs file; null/undefined = not set. */
	prefScale?: number | null;
	/** User-level persisted line height (1.4–2.2) served from the prefs file; null/undefined = not set. */
	prefLineHeight?: number | null;
	/** User-level persisted reading background (white/dim/wood/cyan); null/undefined = pure white. */
	prefBg?: BgPref | null;
	/**
	 * User-level persisted delivery mode for what this page sends. The server normalizes it to a
	 * concrete value before rendering; null/undefined (old server, nothing persisted) means the
	 * product default "followUp". Kept inline instead of importing MessageMode so the page stays
	 * independent of the prefs module.
	 */
	prefMessageMode?: "followUp" | "steer" | null;
	/** GET endpoint that downloads the raw Markdown source of the current document. */
	downloadUrl?: string;
	/** POST endpoint that persists theme/scale changes into the user-level prefs file. */
	prefsUrl?: string;
	/** POST endpoint that submits a question about the selected text. */
	askUrl?: string;
	/** POST endpoint that submits the stashed question queue in one batch (body { items: [{ quote, question }] }). */
	askBatchUrl?: string;
	/** POST endpoint that submits the stashed revision queue in one batch (body { items: [{ quote, comment }] }). */
	reviseUrl?: string;
	/**
	 * Completed revision batch to replay on load: the blocks its quotes touch get a short
	 * highlight wash. null/undefined (or a stale `at`) means nothing to mark.
	 */
	revision?: { batchId: number; highlights: string[]; at: number } | null;
	/** POST endpoint for global agent chat messages (body { message }); omitted = no chat area rendered. */
	chatUrl?: string;
	/**
	 * Same-origin URL of the bundled mermaid ESM runtime. The server appends the
	 * auth token as a query parameter; omitted/empty falls back to "/mermaid.mjs"
	 * so the module stays compilable and demonstrable standalone.
	 */
	mermaidUrl?: string;
	/** Existing Q&A entries embedded at render time so cards survive reloads. */
	qa?: PageQaEntry[];
	/** Version stamp (e.g. v0.6.0 2026-10-13 9311172); omitted = nothing shown in settings. */
	version?: string | null;
	/**
	 * UI language chosen by the server (contract values: "en" | "zh").
	 * Optional — missing or unrecognized values fall back to "en".
	 */
	lang?: Lang | (string & {}) | null;
}

const THEME_BOOT = `<script>
(function () {
	var d = document.documentElement;
	var t = null, s = null, lh = null, b = null;
	try { t = localStorage.getItem("mdp.theme"); s = localStorage.getItem("mdp.scale"); lh = localStorage.getItem("mdp.lineHeight"); b = localStorage.getItem("mdp.bg"); } catch (e) {}
	// Theme priority: local localStorage (last action on this origin) > hint. The server
	// already merged the user-level prefs file into the hint (user prefs > the
	// MD_PREVIEW_THEME env var); the final fallback is "follow system".
	if (t !== "light" && t !== "dark" && t !== "system") {
		var hint = d.getAttribute("data-theme-hint");
		t = (hint === "light" || hint === "dark" || hint === "system") ? hint : "system";
	}
	d.dataset.themePref = t;
	d.dataset.theme = t === "system"
		? (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
		: t;
	if (!(parseFloat(s) > 0)) {
		var ps = parseFloat(d.getAttribute("data-pref-scale") || "");
		if (ps > 0) s = String(ps);
	}
	if (s) d.style.setProperty("--font-scale", s);
	// Line height follows the same priority as font size: local localStorage > the
	// user-level pref pushed by the server (data-pref-line-height).
	if (!(parseFloat(lh) > 0)) {
		var plh = parseFloat(d.getAttribute("data-pref-line-height") || "");
		if (plh > 0) lh = String(plh);
	}
	if (lh) d.style.setProperty("--line-height", lh);
	// Reading background follows the same priority as font size: local localStorage >
	// the user-level pref pushed by the server (data-pref-bg); with neither, pure white.
	if (b !== "white" && b !== "dim" && b !== "wood" && b !== "cyan") {
		var pb = d.getAttribute("data-pref-bg");
		b = (pb === "white" || pb === "dim" || pb === "wood" || pb === "cyan") ? pb : "white";
	}
	d.dataset.bg = b;
	// UI language priority mirrors the theme: localStorage (mdp.lang) > server hint
	// (data-lang-hint) > "en"; fix <html lang> before first paint.
	var lg = null;
	try { lg = localStorage.getItem("mdp.lang"); } catch (e) {}
	if (lg !== "en" && lg !== "zh") {
		var lh2 = d.getAttribute("data-lang-hint");
		lg = (lh2 === "en" || lh2 === "zh") ? lh2 : "en";
	}
	d.dataset.mdpLang = lg;
	d.setAttribute("lang", lg === "zh" ? "zh-CN" : "en");
})();
</script>`;

const PAGE_CSS = `
*, *::before, *::after { box-sizing: border-box; }

:root {
	--font-scale: 1;
	--line-height: 1.75;
	--font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue",
		"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif;
	--font-mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
	--topbar-h: 60px;
	--ease: cubic-bezier(0.23, 1, 0.32, 1);
	/* iOS-like curve: only for surfaces that slide in from a viewport edge. */
	--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
}

:root[data-theme="light"] {
	color-scheme: light;
	--bg: #fbfbfd;
	--bg-elev: #ffffff;
	--text: #1b2027;
	--text-2: #525c6b;
	--text-3: #8a94a3;
	--border: #e7e9ee;
	--border-soft: #eff1f5;
	--accent: #2f6feb;
	--accent-hover: #255ed0;
	--accent-soft: rgba(47, 111, 235, 0.09);
	--code-bg: #f5f6f9;
	--code-head: #eef0f4;
	--inline-code-bg: #f0f2f6;
	--mark-bg: rgba(255, 214, 102, 0.45);
	--quote-bg: #f6f7fa;
	--mmd-err: #e0a03c;
	--shadow-1: 0 1px 2px rgba(16, 24, 40, 0.05), 0 1px 3px rgba(16, 24, 40, 0.06);
	--shadow-2: 0 8px 24px rgba(16, 24, 40, 0.10);
	--topbar-bg: rgba(251, 251, 253, 0.82);
	--scroll-thumb: rgba(16, 24, 40, 0.20);
	--scroll-thumb-hover: rgba(16, 24, 40, 0.36);
}

:root[data-theme="dark"] {
	color-scheme: dark;
	--bg: #0e1116;
	--bg-elev: #141922;
	--text: #e5e9f0;
	--text-2: #a4aec0;
	--text-3: #6d7787;
	--border: #242c38;
	--border-soft: #1c232d;
	--accent: #6ea8fe;
	--accent-hover: #8dbcff;
	--accent-soft: rgba(110, 168, 254, 0.13);
	--code-bg: #11161e;
	--code-head: #171e28;
	--inline-code-bg: #1a2129;
	--mark-bg: rgba(255, 214, 102, 0.25);
	--quote-bg: #131922;
	--mmd-err: #e2ab5c;
	--shadow-1: 0 1px 2px rgba(0, 0, 0, 0.35);
	--shadow-2: 0 8px 28px rgba(0, 0, 0, 0.45);
	--topbar-bg: rgba(14, 17, 22, 0.82);
	--scroll-thumb: rgba(229, 233, 240, 0.18);
	--scroll-thumb-hover: rgba(229, 233, 240, 0.34);
}

/* ---------- reading background (data-bg, pure white by default) ----------
   Only paper-related surface colors are overridden; text, accents and shadows
   stay with the active light/dark theme. */

:root[data-theme="light"][data-bg="white"] {
	--bg: #ffffff;
	--bg-elev: #ffffff;
	--quote-bg: #f7f8fa;
	--code-bg: #f5f6f9;
	--code-head: #eef0f4;
	--inline-code-bg: #f0f2f6;
	--topbar-bg: rgba(255, 255, 255, 0.85);
}

:root[data-theme="light"][data-bg="dim"] {
	--bg: #f4f2ed;
	--bg-elev: #fbfaf7;
	--border: #e4e1d9;
	--border-soft: #eceae4;
	--quote-bg: #edeae3;
	--code-bg: #ecebe5;
	--code-head: #e6e4dc;
	--inline-code-bg: #e9e7e0;
	--topbar-bg: rgba(244, 242, 237, 0.85);
}

:root[data-theme="light"][data-bg="wood"] {
	--bg: #f4ead8;
	--bg-elev: #fbf4e6;
	--border: #e3d6be;
	--border-soft: #ecdfc9;
	--quote-bg: #efe3cc;
	--code-bg: #efe7d4;
	--code-head: #e8dec7;
	--inline-code-bg: #ece2cb;
	--topbar-bg: rgba(244, 234, 216, 0.85);
}

:root[data-theme="light"][data-bg="cyan"] {
	--bg: #e3edec;
	--bg-elev: #f2f7f6;
	--border: #cfe0de;
	--border-soft: #dbe8e6;
	--quote-bg: #dae7e5;
	--code-bg: #dee9e8;
	--code-head: #d6e3e1;
	--inline-code-bg: #d9e5e4;
	--topbar-bg: rgba(227, 237, 236, 0.85);
}

/* Dark variants of the same background preference (matching hue, dark-theme lightness). */
:root[data-theme="dark"][data-bg="dim"] {
	--bg: #171512;
	--bg-elev: #1e1c18;
	--border: #2e2b26;
	--border-soft: #252220;
	--quote-bg: #1c1916;
	--code-bg: #1a1714;
	--code-head: #211e1a;
	--inline-code-bg: #211e19;
	--topbar-bg: rgba(23, 21, 18, 0.85);
}

:root[data-theme="dark"][data-bg="wood"] {
	--bg: #1b1510;
	--bg-elev: #241c14;
	--border: #33291f;
	--border-soft: #2a221a;
	--quote-bg: #211a13;
	--code-bg: #1f1812;
	--code-head: #261e16;
	--inline-code-bg: #261e15;
	--topbar-bg: rgba(27, 21, 16, 0.85);
}

:root[data-theme="dark"][data-bg="cyan"] {
	--bg: #101d1d;
	--bg-elev: #182828;
	--border: #284141;
	--border-soft: #203636;
	--quote-bg: #162323;
	--code-bg: #142222;
	--code-head: #1b2a2a;
	--inline-code-bg: #1a2929;
	--topbar-bg: rgba(16, 29, 29, 0.85);
}

html {
	scroll-behavior: smooth;
	-webkit-text-size-adjust: 100%;
	/* iOS paints a grey flash over any tapped control unless opted out; the :active rules
	   below are the real feedback, and unlike :hover they survive on a touch device. */
	-webkit-tap-highlight-color: transparent;
	/* Both are inherited, so this one declaration covers every scroller in the page. */
	scrollbar-width: thin;
	scrollbar-color: var(--scroll-thumb) transparent;
}

/* ---------- scrollbars ---------- */

/* One idiom for the page, the drawer's timeline, the table of contents and a wide code block:
   no track, a hairline thumb that stays quiet until the pointer reaches for it.

   The drawer scrolls inside a page that also scrolls, and the default scrollbars draw two
   track-coloured columns a few pixels apart at the same right edge - which reads as a stack of
   bars rather than a hierarchy of surfaces. Dropping the track leaves only the thumb, and two
   hairlines 25px apart read as two scroll positions instead of one ugly frame. */
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track,
::-webkit-scrollbar-corner { background: transparent; }
/* Chromium shipped scrollbar-width without inheritance, so the containers that actually scroll
   restate it; Firefox inherits it from html and ignores the repetition. */
.chat-list,
.toc,
.settings-panel,
.qa-panel,
.qa-modal-body,
.code-block pre { scrollbar-width: thin; }
/* Inset by a transparent border: the visible thumb is 4px and floats inside the gutter instead
   of filling it. */
::-webkit-scrollbar-thumb {
	background: var(--scroll-thumb);
	border: 3px solid transparent;
	border-radius: 999px;
	background-clip: content-box;
}
::-webkit-scrollbar-thumb:hover { background: var(--scroll-thumb-hover); background-clip: content-box; }

/* Touch behaviour, declared once instead of per component. manipulation drops the
   double-tap-zoom wait on anything a finger aims at; user-select:none stops a long press
   from selecting a control's own label. It is deliberately not global: selecting the
   document text is the point of this page. */
button,
[role="button"],
[role="radio"],
[role="tab"],
summary,
label,
.dl-btn,
.toc-link,
.to-top {
	touch-action: manipulation;
	user-select: none;
	-webkit-user-select: none;
}

/* Tapping has to answer: the grey flash is gone, so the controls that never had a
   :active state get one. A tint, not a scale - these sit on flat surfaces where a small
   shrink reads as a wobble, and the segmented controls keep their existing scale press. */
.settings-close:active,
.qbtn:active:not([disabled]),
.to-top:active,
.toc-link:active { background: var(--accent-soft); }
/* Filled pills cannot tint - accent-soft would flash them pale - so the accent-backed
   controls press with the segmented controls' scale instead. */
.qa-sel-btn:active { transform: scale(0.97); }
/* The chat send button carries a filled accent background, so it presses with weight
   instead of tint. Opacity keeps it clear of the .primary rule's specificity. */
.chat-input button:active:not([disabled]) { opacity: 0.8; }

body {
	margin: 0;
	background: var(--bg);
	color: var(--text);
	font-family: var(--font-sans);
	font-size: calc(16px * var(--font-scale));
	line-height: var(--line-height);
	transition: background-color 0.25s var(--ease), color 0.25s var(--ease);
	-webkit-font-smoothing: antialiased;
	text-rendering: optimizeLegibility;
}

::selection { background: var(--accent-soft); }

/* ---------- progress + topbar ---------- */

.progress {
	position: fixed;
	top: 0; left: 0; right: 0;
	height: 2px;
	z-index: 60;
	background: transparent;
}
.progress-bar {
	height: 100%;
	/* Full width + scaleX: the only per-frame write on the scroll path, and it never
	   invalidates layout. A width transition here would lag behind the scroll position. */
	width: 100%;
	transform: scaleX(0);
	transform-origin: left center;
	background: linear-gradient(90deg, var(--accent), var(--accent-hover));
}

.topbar {
	position: sticky;
	top: 0;
	z-index: 50;
	height: var(--topbar-h);
	background: var(--topbar-bg);
	backdrop-filter: blur(14px) saturate(1.4);
	-webkit-backdrop-filter: blur(14px) saturate(1.4);
	/* The hairline belongs to the bar, not to the scroll state: it is drawn at rest so the
	   title strip always has an edge over the page. Scrolling only adds elevation. */
	border-bottom: 1px solid var(--border);
	transition: box-shadow 0.25s var(--ease), background-color 0.25s var(--ease);
}
.topbar.scrolled { box-shadow: var(--shadow-1); }

.topbar-inner {
	width: 100%;
	height: 100%;
	padding: 0 24px;
	display: flex;
	align-items: center;
	gap: 16px;
}

.brand {
	display: flex;
	align-items: center;
	gap: 12px;
	min-width: 0;
	flex: 1;
}
.brand-mark {
	width: 32px; height: 32px;
	flex: none;
	border-radius: 9px;
	display: grid;
	place-items: center;
	background: var(--accent-soft);
	color: var(--accent);
}
.brand-text { min-width: 0; }
.doc-title {
	font-size: 0.95rem;
	font-weight: 650;
	letter-spacing: -0.01em;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
.doc-sub {
	font-size: 0.74rem;
	color: var(--text-3);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	/* Flex item of .doc-meta: without this the nowrap path stops shrinking. */
	min-width: 0;
}
.doc-meta {
	display: flex;
	align-items: center;
	gap: 7px;
	min-width: 0;
}
.doc-cwd {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	flex: none;
	min-width: 0;
	max-width: 46%;
	padding: 1px 8px;
	border: 1px solid var(--border);
	border-radius: 999px;
	background: var(--accent-soft);
	font-size: 0.7rem;
	line-height: 1.5;
	color: var(--text-2);
	white-space: nowrap;
}
.doc-cwd[hidden] { display: none; }
.doc-cwd[hidden] + .doc-meta-sep { display: none; }
.doc-cwd-label { color: var(--text-3); }
.doc-cwd-name {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	font-weight: 600;
}
.doc-meta-sep { color: var(--text-3); }

.controls { display: flex; align-items: center; gap: 10px; flex: none; }

.seg {
	display: inline-flex;
	align-items: center;
	gap: 2px;
	padding: 3px;
	border: 1px solid var(--border);
	border-radius: 10px;
	background: var(--bg-elev);
}
.seg button {
	appearance: none;
	border: 0;
	background: transparent;
	color: var(--text-2);
	height: 28px;
	min-width: 30px;
	padding: 0 8px;
	border-radius: 7px;
	font: inherit;
	font-size: 0.8rem;
	cursor: pointer;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 5px;
	transition: background-color 0.18s var(--ease), color 0.18s var(--ease), transform 0.12s var(--ease);
}
.seg button:hover { background: var(--accent-soft); color: var(--text); }
.seg button:active { transform: scale(0.94); }
.seg button.active { background: var(--accent); color: #fff; }
:root[data-theme="dark"] .seg button.active { color: #0e1116; }
.seg button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.seg svg { width: 15px; height: 15px; }

/* Reading-background swatches: the dot is the paper color of that preset. */
.seg button.bg-swatch { width: 24px; min-width: 24px; padding: 0; }
.seg button.bg-swatch::after {
	content: "";
	width: 14px;
	height: 14px;
	border-radius: 50%;
	background: var(--dot);
	border: 1px solid rgba(120, 110, 95, 0.55);
}
.seg button.bg-swatch:hover { background: var(--accent-soft); }
.seg button.bg-swatch.active { background: transparent; box-shadow: inset 0 0 0 1.5px var(--accent); }

/* Download / export HTML: icon buttons in one group; <a> and <button> share the styling. */
.seg .dl-btn {
	border: 0;
	background: transparent;
	color: var(--text-2);
	height: 28px;
	min-width: 30px;
	padding: 0 8px;
	border-radius: 7px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	text-decoration: none;
	transition: background-color 0.18s var(--ease), color 0.18s var(--ease), transform 0.12s var(--ease);
}
.seg button.dl-btn { font: inherit; cursor: pointer; }
.seg .dl-btn:hover { background: var(--accent-soft); color: var(--text); }
.seg .dl-btn:active { transform: scale(0.94); }
.seg .dl-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.dl-btn.busy { opacity: 0.5; pointer-events: none; }

#fontValue {
	min-width: 42px;
	text-align: center;
	font-size: 0.76rem;
	font-variant-numeric: tabular-nums;
	color: var(--text-2);
	user-select: none;
}

/* Message-mode picker: two mutually exclusive radios that reuse the segmented look,
   plus one line explaining the selected mode. */
.seg button[role="radio"] { min-width: 0; padding: 0 10px; font-size: 0.78rem; }

/* Settings popover. Six groups of display preferences laid out flat in the topbar
   crowded out the document title and pushed the chip row past the header; behind one
   gear they stay a click away without competing with the content. The panel is not
   modal: it previews changes live and closes on an outside press, Escape or the gear. */
.settings { position: relative; flex: none; }
.gear-btn {
	appearance: none;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 34px;
	height: 34px;
	padding: 0;
	border: 1px solid var(--border);
	border-radius: 10px;
	background: var(--bg-elev);
	color: var(--text-2);
	cursor: pointer;
	transition: background-color 0.18s var(--ease), color 0.18s var(--ease), transform 0.12s var(--ease);
}
.gear-btn:hover { background: var(--accent-soft); color: var(--text); }
.gear-btn:active { transform: scale(0.94); }
.gear-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.gear-btn svg { width: 16px; height: 16px; }
.settings[data-open="1"] .gear-btn { background: var(--accent); border-color: var(--accent); color: #fff; }
:root[data-theme="dark"] .settings[data-open="1"] .gear-btn { color: #0e1116; }

.settings-panel {
	position: absolute;
	top: calc(100% + 8px);
	right: 0;
	z-index: 96;
	width: 290px;
	max-width: calc(100vw - 20px);
	display: grid;
	gap: 6px;
	padding: 12px;
	background: var(--bg-elev);
	border: 1px solid var(--border);
	border-radius: 12px;
	box-shadow: var(--shadow-2);
	font-size: 0.8rem;
	/* Short viewports must still reach the last row. dvh, not vh: a panel anchored under
	   the topbar must not be sized against a viewport the URL bar is currently eating. */
	max-height: min(70dvh, 520px);
	overflow-y: auto;
	overscroll-behavior: contain;
	/* Anchored to the gear: the panel grows out of the button that opened it. */
	transform-origin: right top;
	/* Replays every time [hidden] is removed, same trick as the ask panel. */
	animation: settings-in 150ms var(--ease) both;
}
/* display: grid above would beat the UA [hidden] rule, so state the hiding explicitly. */
.settings-panel[hidden] { display: none; }
/* The panel ends on something factual: the build the page was rendered by, one hairline
   below the last toggle, quiet enough not to compete with the controls above it. */
.settings-version {
	margin-top: 10px;
	padding-top: 10px;
	border-top: 1px solid var(--border-soft);
	color: var(--text-3);
	font-size: 0.72rem;
	line-height: 1.4;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
.settings-version[hidden] { display: none; }
/* Opened from the keyboard: the user is already mid-action, so it just appears. */
.settings-panel[data-instant] { animation: none; }
.settings-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 2px; }
.settings-title { font-weight: 650; font-size: 0.82rem; }
.settings-close {
	appearance: none;
	border: 0;
	background: transparent;
	color: var(--text-3);
	font: inherit;
	font-size: 1rem;
	line-height: 1;
	width: 24px;
	height: 24px;
	border-radius: 7px;
	cursor: pointer;
	transition: background-color 0.18s var(--ease), color 0.18s var(--ease);
}
.settings-close:hover { background: var(--accent-soft); color: var(--text); }
.settings-close:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.set-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 30px; }
.set-row .seg { flex: none; }
.set-label {
	color: var(--text-3);
	font-size: 0.74rem;
	white-space: nowrap;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
}
.settings-panel .seg { padding: 2px; border-radius: 9px; }
.settings-panel .seg button { height: 26px; min-width: 26px; padding: 0 7px; }
.settings-panel .seg button.bg-swatch { width: 22px; min-width: 22px; }
.set-hint { font-size: 0.68rem; line-height: 1.4; color: var(--text-3); margin: -2px 0 4px; }

/* Touch targets. A mouse gets away with 26px segments; a finger does not, so a coarse
   pointer trades a little density for hit areas that land. Keyed to the pointer, not to
   a width breakpoint: a touchscreen laptop needs this, a narrow desktop window does not. */
@media (pointer: coarse) {
	.gear-btn { width: 40px; height: 40px; border-radius: 11px; }
	.settings-panel { width: 300px; padding: 14px; }
	.settings-close { width: 32px; height: 32px; }
	.set-row { min-height: 40px; }
	.settings-panel .seg button { height: 34px; min-width: 36px; }
	.settings-panel .seg button.bg-swatch { width: 32px; min-width: 32px; }
}

.live-pill {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-size: 0.72rem;
	color: var(--text-3);
	padding: 4px 10px;
	border-radius: 999px;
	border: 1px solid var(--border);
	background: var(--bg-elev);
	white-space: nowrap;
}
.live-dot {
	width: 7px; height: 7px;
	border-radius: 50%;
	background: #34c77b;
	transition: background-color 0.25s var(--ease);
}
.live-pill.down .live-dot { background: #e0a03c; }
.live-pill.down { color: var(--text-2); }

/* ---------- layout ---------- */

.layout {
	/* 780 + 32 + 236 + 24*2 = 1096: the grid columns are sized so the two cards
	   keep exactly one 32px gutter, with no leftover track width to widen it. */
	max-width: 1096px;
	margin: 0 auto;
	padding: 40px 24px 120px;
	position: relative;
	display: grid;
	grid-template-columns: minmax(0, 780px) 236px;
	justify-content: center;
	gap: 32px;
	align-items: start;
}

.article {
	/* Column only: the visible card is .content, so the chat + footer stay outside it. */
	min-width: 0;
	animation: rise 0.5s var(--ease) both;
}

/* ---------- card surface (article body + toc) ----------
   One token set keeps the two columns identical, and lets the export/print paths
   flatten both cards by resetting four custom properties. */

.content, .toc {
	--card-bg: var(--bg-elev);
	--card-border: 1px solid var(--border);
	--card-shadow: var(--shadow-1);
	--card-radius: 8px;
	background: var(--card-bg);
	border: var(--card-border);
	border-radius: var(--card-radius);
	box-shadow: var(--card-shadow);
}

/* Theme / paper switches repaint everything at once. Let the surfaces the reader is
   actually looking at cross over on the same 0.25s curve as body and .topbar, instead of
   flashing to the new colour while the page margins fade.
   Text colour is deliberately excluded: glyph edges jumping colour is not what reads as a
   flash, and adding it means a transition on every heading, code token and table cell. */
.content, .toc, .chat,
.code-block, .code-head, .content table, .content th,
.content pre.mermaid, .content .mermaid-rendered {
	transition:
		background-color 0.25s var(--ease),
		border-color 0.25s var(--ease),
		box-shadow 0.25s var(--ease);
}

/* The white paper preset erases the body/card tonal step (bg and bg-elev are the same
   colour), so on that preset the card leans on a stronger shadow to stay a card. */
:root[data-theme="light"][data-bg="white"] .content,
:root[data-theme="light"][data-bg="white"] .toc {
	--card-shadow: 0 1px 2px rgba(16, 24, 40, 0.06), 0 4px 14px rgba(16, 24, 40, 0.08);
}

.content {
	--card-pad: 32px 36px;
	padding: var(--card-pad);
}

.toc {
	--toc-pad: 16px 18px;
	padding: var(--toc-pad);
}

/* The saved snapshot is content: drop the card chrome the shell needs on screen. */
html[data-export] .content,
html[data-export] .toc {
	--card-bg: transparent;
	--card-border: 0;
	--card-shadow: none;
	--card-radius: 0;
	--card-pad: 0;
	--toc-pad: 0;
}
/* Exported documents keep the conversation in normal flow at every viewport size. */
html[data-export] .chat { position: static; width: auto; max-height: none; margin-top: 32px; }
html[data-export] .chat-list { overflow: visible; }

/* Chat message bodies reuse .content only for its typography (headings, lists, code,
   tables, mermaid); the card chrome they would inherit from the article card reads as
   a floating white card nested inside the tinted chat rows, so it is reset here. */
.chat-body.content {
	background: transparent;
	border: 0;
	box-shadow: none;
	border-radius: 0;
	padding: 0;
}

@keyframes rise {
	from { opacity: 0; transform: translateY(10px); }
	to { opacity: 1; transform: none; }
}

/* A reply card entering the rail: opacity only, no travel (its position is owned by
   layoutQaCards() and animated through transform). */
@keyframes qa-enter {
	from { opacity: 0; }
}

/* Full-reply modal: the scrim fades (no travel), the card settles from 0.97. */
@keyframes qa-modal-scrim-in {
	from { opacity: 0; }
}
@keyframes qa-modal-card-in {
	from { opacity: 0; transform: scale(0.97); }
}

/* A new chat turn: smaller travel than the rise keyframe, it is a local insert in an area
   the reader is already looking at, not a page entrance. */
@keyframes chat-turn-in {
	from { opacity: 0; transform: translateY(6px); }
}

/* Only the answer body fades when pending becomes answered; the existing turn stays still. */
@keyframes chat-answer-in {
	from { opacity: 0; }
}

/* Ask / revise panel: anchored to the selection button's top-left corner, so the scale
   starts from the control the reader just pressed. */
@keyframes qa-panel-in {
	from { opacity: 0; transform: scale(0.96); }
}
/* Mobile bottom drawer: a solid surface slides, it does not fade. */
@keyframes qa-panel-drawer-in {
	from { transform: translateY(100%); }
}
/* Settings popover: grows out of the gear. The reduced-motion floor collapses it to
   an instant appearance - a popover is not something to watch, only to stop noticing. */
@keyframes settings-in {
	from { opacity: 0; transform: translateY(-4px) scale(0.97); }
}

.content > :first-child { margin-top: 0; }

/* ---------- typography ---------- */

.content h1, .content h2, .content h3, .content h4, .content h5, .content h6 {
	font-weight: 650;
	letter-spacing: -0.012em;
	line-height: 1.35;
	scroll-margin-top: calc(var(--topbar-h) + 24px);
	position: relative;
}
.content h1 { font-size: 2em; margin: 1.6em 0 0.7em; padding-bottom: 0.35em; border-bottom: 1px solid var(--border-soft); }
.content h2 { font-size: 1.52em; margin: 1.8em 0 0.65em; }
.content h3 { font-size: 1.24em; margin: 1.6em 0 0.55em; }
.content h4 { font-size: 1.06em; margin: 1.5em 0 0.5em; }
.content h5, .content h6 { font-size: 1em; margin: 1.4em 0 0.5em; color: var(--text-2); }

.heading-anchor {
	position: absolute;
	left: -0.9em;
	opacity: 0;
	color: var(--text-3);
	text-decoration: none;
	font-weight: 400;
	transition: opacity 0.18s var(--ease);
	padding-right: 0.2em;
}
.content h1:hover .heading-anchor,
.content h2:hover .heading-anchor,
.content h3:hover .heading-anchor,
.content h4:hover .heading-anchor,
.content h5:hover .heading-anchor,
.content h6:hover .heading-anchor { opacity: 0.85; }
.heading-anchor:hover { color: var(--accent); }

.content p { margin: 0.95em 0; }
.content a { color: var(--accent); text-decoration: none; border-bottom: 1px solid transparent; transition: border-color 0.18s var(--ease), color 0.18s var(--ease); }
.content a:hover { border-bottom-color: var(--accent); }

.content strong { font-weight: 650; }
.content mark { background: var(--mark-bg); color: inherit; padding: 0.05em 0.25em; border-radius: 3px; }

.content ul, .content ol { margin: 0.9em 0; padding-left: 1.6em; }
.content li { margin: 0.32em 0; }
.content li > ul, .content li > ol { margin: 0.28em 0; }
.content li::marker { color: var(--text-3); }

.content input[type="checkbox"] {
	accent-color: var(--accent);
	margin-right: 0.5em;
	transform: translateY(1.5px);
}
.content .task-list-item { list-style: none; margin-left: -1.55em; }

.content hr {
	border: 0;
	height: 1px;
	background: var(--border);
	margin: 2.4em 0;
}

.content blockquote {
	margin: 1.3em 0;
	padding: 0.75em 1.25em;
	border-left: 3px solid var(--accent);
	background: var(--quote-bg);
	border-radius: 0 10px 10px 0;
	color: var(--text-2);
}
.content blockquote > :first-child { margin-top: 0.15em; }
.content blockquote > :last-child { margin-bottom: 0.15em; }

/* ---------- GitHub-style admonitions ([!NOTE] … [!CAUTION]) ---------- */
.content .admonition {
	margin: 1.3em 0;
	padding: 0.8em 1.1em;
	border: 1px solid var(--adm-border);
	border-left: 3px solid var(--adm-accent);
	border-radius: 0 10px 10px 0;
	background: var(--adm-bg);
}
.content .admonition-title {
	display: flex;
	align-items: center;
	gap: 0.45em;
	margin: 0 0 0.35em;
	font-size: 0.86em;
	font-weight: 650;
	letter-spacing: 0.01em;
	color: var(--adm-accent);
}
.content .admonition-title::before {
	content: "";
	width: 7px;
	height: 7px;
	border-radius: 50%;
	background: currentColor;
	flex: none;
}
.content .admonition-body > :first-child { margin-top: 0; }
.content .admonition-body > :last-child { margin-bottom: 0; }
.content .admonition-note { --adm-accent: #1f5fd1; --adm-border: rgba(47, 111, 235, 0.22); --adm-bg: rgba(47, 111, 235, 0.06); }
.content .admonition-tip { --adm-accent: #177a4c; --adm-border: rgba(23, 122, 76, 0.22); --adm-bg: rgba(23, 122, 76, 0.06); }
.content .admonition-important { --adm-accent: #7a3fd1; --adm-border: rgba(122, 63, 209, 0.22); --adm-bg: rgba(122, 63, 209, 0.06); }
.content .admonition-warning { --adm-accent: #a45c00; --adm-border: rgba(164, 92, 0, 0.24); --adm-bg: rgba(164, 92, 0, 0.08); }
.content .admonition-caution { --adm-accent: #b32d3f; --adm-border: rgba(179, 45, 63, 0.24); --adm-bg: rgba(179, 45, 63, 0.07); }
:root[data-theme="dark"] .content .admonition-note { --adm-accent: #7fb0ff; --adm-border: rgba(127, 176, 255, 0.28); --adm-bg: rgba(110, 168, 254, 0.10); }
:root[data-theme="dark"] .content .admonition-tip { --adm-accent: #5fd39b; --adm-border: rgba(95, 211, 155, 0.26); --adm-bg: rgba(74, 222, 128, 0.09); }
:root[data-theme="dark"] .content .admonition-important { --adm-accent: #c39bff; --adm-border: rgba(195, 155, 255, 0.26); --adm-bg: rgba(168, 85, 247, 0.10); }
:root[data-theme="dark"] .content .admonition-warning { --adm-accent: #f0b45c; --adm-border: rgba(240, 180, 92, 0.26); --adm-bg: rgba(245, 158, 11, 0.10); }
:root[data-theme="dark"] .content .admonition-caution { --adm-accent: #f08a96; --adm-border: rgba(240, 138, 150, 0.26); --adm-bg: rgba(239, 68, 68, 0.10); }

/* ---------- footnotes ---------- */
.content sup.footnote-ref { line-height: 0; }
.content sup.footnote-ref a {
	font-size: 0.72em;
	text-decoration: none;
	border-bottom: 0;
	padding: 0 0.15em;
	color: var(--accent);
}
.content sup.footnote-ref a:hover { border-bottom: 1px solid var(--accent); }
.content .footnotes {
	margin-top: 3em;
	padding-top: 1em;
	border-top: 1px solid var(--border);
	font-size: 0.88em;
	color: var(--text-2);
}
.content .footnotes ol { margin: 0.4em 0 0; padding-left: 1.4em; }
.content .footnotes li { margin: 0.5em 0; }
.content .footnotes li > :first-child { margin-top: 0; }
.content .footnotes li > :last-child { margin-bottom: 0; }
.content .footnote-backrefs { margin: 0.25em 0 0; }
.content .footnote-backrefs a {
	text-decoration: none;
	border-bottom: 0;
	color: var(--text-3);
	margin-right: 0.35em;
}
.content .footnote-backrefs a:hover { color: var(--accent); }
.content .footnote-backrefs sup { font-size: 0.7em; }

.content img,
.qa-a img,
.qa-modal-body img,
.chat-body img { max-width: 100%; height: auto; border-radius: 10px; box-shadow: var(--shadow-1); cursor: zoom-in; }
.content a img,
.qa-a a img,
.qa-modal-body a img,
.chat-body a img { cursor: pointer; }

.content code {
	font-family: var(--font-mono);
	font-size: 0.875em;
	background: var(--inline-code-bg);
	border: 1px solid var(--border-soft);
	padding: 0.12em 0.38em;
	border-radius: 6px;
	white-space: break-spaces;
	word-break: break-word;
}
.content pre code {
	background: none;
	border: 0;
	padding: 0;
	font-size: 0.855em;
	line-height: 1.7;
	white-space: pre;
	word-break: normal;
}

/* ---------- code blocks ---------- */

.code-block {
	margin: 1.5em 0;
	border: 1px solid var(--border);
	border-radius: 12px;
	overflow: hidden;
	background: var(--code-bg);
}
.code-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding: 7px 12px 7px 16px;
	background: var(--code-head);
	border-bottom: 1px solid var(--border-soft);
}
.code-lang {
	font-family: var(--font-mono);
	font-size: 0.72rem;
	letter-spacing: 0.04em;
	color: var(--text-3);
	user-select: none;
}
.copy-btn {
	appearance: none;
	border: 1px solid var(--border);
	background: var(--bg-elev);
	color: var(--text-2);
	font: inherit;
	font-size: 0.72rem;
	line-height: 1;
	padding: 5px 10px;
	border-radius: 7px;
	cursor: pointer;
	transition: color 0.18s var(--ease), border-color 0.18s var(--ease), transform 0.12s var(--ease);
}
.copy-btn:hover { color: var(--accent); border-color: var(--accent); }
.copy-btn:active { transform: scale(0.93); }
.copy-btn.done { color: #34c77b; border-color: #34c77b; }
.code-block pre {
	margin: 0;
	padding: 16px 18px;
	overflow-x: auto;
	tab-size: 4;
}
/* The horizontal bar is the shared idiom declared at the top of the stylesheet. */

/* syntax tokens */
.tok-c { color: var(--text-3); font-style: italic; }
.tok-s { color: #2f9c6b; }
.tok-k { color: #b5731f; font-weight: 550; }
.tok-n { color: #9a5fd0; }
.tok-f { color: var(--accent); }
.tok-y { color: #d0562e; }
.tok-t { color: #2b8a9e; }
:root[data-theme="dark"] .tok-s { color: #6bcf9e; }
:root[data-theme="dark"] .tok-k { color: #e2ab5c; }
:root[data-theme="dark"] .tok-n { color: #c39bf0; }
:root[data-theme="dark"] .tok-y { color: #ef9267; }
:root[data-theme="dark"] .tok-t { color: #6fc2d8; }

/* ---------- mermaid diagrams ---------- */

.content pre.mermaid,
.content .mermaid-rendered {
	max-width: 100%;
	margin: 1.5em auto;
	padding: 18px;
	background: var(--code-bg);
	border: 0; /* do not inherit code-block borders */
	border-radius: 12px;
	overflow-x: auto;
}
.content pre.mermaid {
	font-family: var(--font-mono);
	font-size: 0.855em;
	line-height: 1.7;
	white-space: pre;
}
.content .mermaid-rendered,
.qa-a .mermaid-rendered,
.qa-modal-body .mermaid-rendered,
.chat-body .mermaid-rendered { position: relative; text-align: center; cursor: zoom-in; }
html[data-export] .content img,
html[data-export] .content .mermaid-rendered { cursor: auto; }
.content pre.mermaid svg,
.content .mermaid-rendered svg { max-width: 100%; height: auto; }
.content .mermaid-rendered.mermaid-enter {
	animation: mmd-enter 160ms var(--ease) both;
}
html[data-export] .content .mermaid-rendered.mermaid-enter {
	animation: none;
}
@keyframes mmd-enter {
	from { opacity: 0; }
	to { opacity: 1; }
}

/* Loading: pulse the placeholder pre (escaped source). */
.content pre.mermaid[data-status="loading"] { animation: mmdPulse 1.3s ease-in-out infinite; }
@keyframes mmdPulse {
	0%, 100% { opacity: 1; }
	50% { opacity: 0.45; }
}
/* Render failed: keep plain-source styling, only add a warning-colored border. */
.content pre.mermaid[data-status="error"] { border: 1px solid var(--mmd-err); }

/* ---------- media actions & lightbox modal ---------- */

.media-img-wrap {
	position: relative;
	display: inline-block;
	max-width: 100%;
	line-height: 0;
	vertical-align: middle;
}
.media-actions {
	position: absolute;
	top: 10px;
	right: 10px;
	z-index: 4;
	display: flex;
	align-items: center;
	gap: 4px;
	padding: 3px;
	border-radius: 9px;
	background: var(--bg-elev);
	border: 1px solid var(--border);
	box-shadow: var(--shadow-1);
	opacity: 0;
	transition: opacity 0.16s var(--ease);
}
.mermaid-rendered:hover .media-actions,
.mermaid-rendered:focus-within .media-actions,
.media-img-wrap:hover .media-actions,
.media-img-wrap:focus-within .media-actions { opacity: 1; }
@media (hover: none) {
	.media-actions { opacity: 0.92; }
}
.media-action-btn {
	appearance: none;
	border: 0;
	background: transparent;
	color: var(--text-2);
	width: 28px;
	height: 28px;
	padding: 0;
	border-radius: 6px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
	transition: background-color 0.16s var(--ease), color 0.16s var(--ease), transform 0.12s var(--ease);
}
.media-action-btn:hover { color: var(--accent); background: var(--accent-soft); }
.media-action-btn:active { transform: scale(0.93); }

.media-modal {
	position: fixed;
	inset: 0;
	z-index: 450;
	display: none;
	align-items: center;
	justify-content: center;
	padding: 20px;
	background: rgba(14, 17, 22, 0.68);
	animation: qa-modal-scrim-in 180ms var(--ease) both;
}
.media-modal.show { display: flex; }
.media-modal-card {
	width: min(94vw, 1240px);
	height: min(90vh, 900px);
	display: flex;
	flex-direction: column;
	background: var(--bg-elev);
	border: 1px solid var(--border);
	border-radius: 14px;
	box-shadow: var(--shadow-2);
	overflow: hidden;
	transform-origin: center;
	animation: qa-modal-card-in 200ms var(--ease) both;
}
.media-modal-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding: 10px 14px;
	border-bottom: 1px solid var(--border);
	flex-shrink: 0;
}
.media-modal-title {
	font-weight: 600;
	font-size: 0.9rem;
	color: var(--text);
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.media-modal-tools {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-shrink: 0;
}
.media-modal-tool,
.media-modal-dl {
	appearance: none;
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-2);
	font: inherit;
	font-size: 0.78rem;
	font-weight: 550;
	height: 30px;
	padding: 0 10px;
	border-radius: 7px;
	display: inline-flex;
	align-items: center;
	gap: 5px;
	cursor: pointer;
	transition: color 0.16s var(--ease), border-color 0.16s var(--ease), background-color 0.16s var(--ease);
}
.media-modal-dl svg { width: 14px; height: 14px; flex-shrink: 0; }
.media-modal-tool:hover,
.media-modal-dl:hover { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
.media-modal-tool[hidden],
.media-modal-dl[hidden] { display: none; }
.media-modal-zoom-val { min-width: 54px; justify-content: center; font-variant-numeric: tabular-nums; }
.media-modal-close {
	appearance: none;
	border: 0;
	background: none;
	font: inherit;
	font-size: 1.25rem;
	line-height: 1;
	color: var(--text-3);
	cursor: pointer;
	padding: 2px 7px;
	border-radius: 6px;
}
.media-modal-close:hover { color: var(--text); background: var(--accent-soft); }
.media-modal-stage {
	flex: 1;
	min-height: 0;
	overflow: auto;
	display: flex;
	padding: 24px;
	background: var(--bg);
}
.media-modal[data-media-kind="mermaid"] .media-modal-stage { background: var(--code-bg); }
.media-modal-stage.is-pannable { cursor: grab; }
.media-modal-stage.is-panning { cursor: grabbing; user-select: none; }
.media-modal-canvas {
	margin: auto;
	flex-shrink: 0;
	line-height: 0;
}
.media-modal-canvas img {
	display: block;
	border-radius: 8px;
	box-shadow: var(--shadow-1);
	max-width: none;
}
.media-modal-canvas svg {
	display: block;
	max-width: none !important;
}
@media (max-width: 640px) {
	.media-modal { padding: 10px; }
	.media-modal-card { width: 100%; height: 92vh; border-radius: 12px; }
	.media-modal-head { flex-wrap: wrap; gap: 8px; padding: 10px 12px; }
	.media-modal-stage { padding: 14px; }
}

/* ---------- tables ---------- */

.table-wrap {
	margin: 1.5em 0;
	overflow-x: auto;
	border: 1px solid var(--border);
	border-radius: 12px;
}
.content table {
	border-collapse: collapse;
	width: 100%;
	font-size: 0.93em;
	background: var(--bg-elev);
}
.content th, .content td {
	border-bottom: 1px solid var(--border-soft);
	padding: 10px 16px;
	text-align: left;
	vertical-align: top;
}
.content th {
	background: var(--code-head);
	font-weight: 600;
	font-size: 0.92em;
	white-space: nowrap;
}
.content tbody tr:last-child td { border-bottom: 0; }
.content tbody tr { transition: background-color 0.15s var(--ease); }

/* ---------- toc ---------- */

.toc {
	position: sticky;
	top: calc(var(--topbar-h) + 32px);          /* unchanged: 32 == card gap, reads as one rhythm */
	max-height: calc(100vh - var(--topbar-h) - 64px);  /* border-box: padding is inside, nothing clips */
	overflow-y: auto;
	overscroll-behavior: contain;
	font-size: 0.82rem;
	/* Two columns read as one block when they start together; 60ms of delay turns the nav
	   into the follow-through of the article instead of a simultaneous fade. */
	animation: rise 0.5s var(--ease) 60ms both;
}
.toc.hidden { display: none; }
.toc-title {
	font-size: 0.72rem;
	font-weight: 650;
	letter-spacing: 0.09em;
	text-transform: uppercase;
	color: var(--text-3);
	margin-bottom: 12px;
}
.toc-link {
	display: block;
	padding: 4px 10px;
	margin-left: -10px;
	border-left: 2px solid transparent;
	color: var(--text-3);
	text-decoration: none;
	line-height: 1.5;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	transition: color 0.18s var(--ease), border-color 0.18s var(--ease), transform 0.18s var(--ease);
}
.toc-link.active { color: var(--accent); border-left-color: var(--accent); font-weight: 550; }
.toc-link.level-2 { padding-left: 22px; }
.toc-link.level-3 { padding-left: 36px; }
.toc-link.level-4, .toc-link.level-5, .toc-link.level-6 { padding-left: 50px; }

/* ---------- footer, toast, to-top ---------- */

.doc-foot {
	margin-top: 64px;
	padding-top: 20px;
	border-top: 1px solid var(--border-soft);
	color: var(--text-3);
	font-size: 0.78rem;
	display: flex;
	align-items: center;
	gap: 8px;
}

.toast {
	position: fixed;
	left: 50%;
	bottom: 32px;
	transform: translate(-50%, 10px);
	background: var(--text);
	color: var(--bg);
	padding: 9px 18px;
	border-radius: 999px;
	font-size: 0.82rem;
	box-shadow: var(--shadow-2);
	opacity: 0;
	pointer-events: none;
	transition: opacity 0.25s var(--ease), transform 0.25s var(--ease);
	z-index: 80;
}
.toast.show { opacity: 1; transform: translate(-50%, 0); }

.to-top {
	position: fixed;
	right: 28px;
	bottom: 28px;
	width: 40px; height: 40px;
	border-radius: 12px;
	border: 1px solid var(--border);
	background: var(--bg-elev);
	color: var(--text-2);
	cursor: pointer;
	display: grid;
	place-items: center;
	box-shadow: var(--shadow-1);
	opacity: 0;
	visibility: hidden;
	transform: translateY(8px);
	transition: opacity 0.25s var(--ease), transform 0.25s var(--ease), visibility 0.25s, color 0.18s var(--ease);
	z-index: 70;
}
.to-top.show { opacity: 1; visibility: visible; transform: none; }
.to-top svg { width: 16px; height: 16px; }

/* ---------- qa rail (Agent reply cards) ---------- */

.qa-rail { display: none; }
.layout.with-qa .qa-rail { display: block; position: absolute; left: 0; top: 0; bottom: 0; width: 320px; z-index: 5; }

.qa-card {
	position: absolute;
	left: 0; right: 0;
	top: 0;
	transform: translateY(0);
	background: var(--bg-elev);
	border: 1px dashed var(--border);
	border-radius: 8px;
	padding: 12px 14px;
	box-shadow: var(--shadow-1);
	font-size: 0.875em;
	line-height: 1.6;
	pointer-events: auto;
	transition: transform 220ms var(--ease);
	animation: qa-enter 160ms var(--ease) both;
}
/* First placement must not slide: layoutQaCards() writes the final offset in the same task
   the card is created in, so a 220ms travel from y=0 would read as the card falling in
   from the top of the rail. */
.qa-card[data-fresh] { transition: none; }
.qa-card.pending { border-style: dashed; box-shadow: none; }
/* Squeezed windows: the rail overlays the card on purpose, so lift it visually.
   Alternatives left out on purpose: hiding the rail below ~1696px loses every answer, and
   narrowing the article column while QA is present makes the text reflow on the first card. */
.layout.qa-tight .qa-card { box-shadow: var(--shadow-2); }
.qa-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px; }
.qa-badge { font-size: 0.75rem; font-weight: 650; color: var(--accent); background: var(--accent-soft); padding: 2px 8px; border-radius: 999px; white-space: nowrap; }
.qa-time { font-size: 0.75rem; color: var(--text-3); white-space: nowrap; }
.qa-label { font-weight: 650; margin-right: 4px; }
.qa-quote {
	border-left: 3px solid #e88911;
	background: rgba(232, 137, 17, 0.1);
	padding: 5px 8px;
	border-radius: 0 6px 6px 0;
	color: var(--text-2);
	margin: 6px 0;
	overflow: hidden;
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	word-break: break-all;
}
.qa-q { color: var(--text-2); margin: 4px 0; word-break: break-all; }
.qa-a { color: var(--text); }
.qa-a > :first-child { margin-top: 0.2em; }
.qa-a > :last-child { margin-bottom: 0.2em; }
.qa-a code { font-size: 0.85em; }
/* Long answers are clamped to a few lines; a "view full text" button
   (revealed only when the clamp actually hides content) opens a centered
   modal with the complete reply. */
.qa-a.clampable { display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; }
.qa-a.is-clamped { -webkit-line-clamp: 6; }
.qa-more {
	appearance: none;
	border: 0;
	background: none;
	padding: 4px 0 0;
	font: inherit;
	font-size: 0.78rem;
	font-weight: 600;
	color: var(--accent);
	cursor: pointer;
}
.qa-more:hover { color: var(--accent-hover); text-decoration: underline; }

/* Centered modal showing the full reply of a clamped card. */
.qa-modal {
	position: fixed;
	inset: 0;
	z-index: 400;
	display: none;
	align-items: center;
	justify-content: center;
	padding: 24px;
	background: rgba(14, 17, 22, 0.5);
	/* Replays on every .show toggle: the display flip from none to flex restarts it. */
	animation: qa-modal-scrim-in 180ms var(--ease) both;
}
.qa-modal.show { display: flex; }
.qa-modal-card {
	width: min(760px, 100%);
	max-height: min(82vh, 900px);
	display: flex;
	flex-direction: column;
	background: var(--bg-elev);
	border: 1px solid var(--border);
	border-radius: 14px;
	box-shadow: var(--shadow-2);
	/* A centered modal grows from the centre. Do NOT anchor this to the trigger - that is
	   the popover rule, not the modal rule. */
	transform-origin: center;
	animation: qa-modal-card-in 200ms var(--ease) both;
}
.qa-modal-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding: 12px 16px;
	border-bottom: 1px solid var(--border);
}
.qa-modal-heading { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 8px; min-width: 0; }
.qa-modal-title { font-weight: 650; font-size: 0.95rem; }
.qa-modal-note { color: var(--text-3); font-size: 0.78rem; font-weight: 400; }
.qa-modal-close {
	appearance: none;
	border: 0;
	background: none;
	font: inherit;
	font-size: 1.25rem;
	line-height: 1;
	color: var(--text-3);
	cursor: pointer;
	padding: 2px 6px;
	border-radius: 6px;
}
.qa-modal-close:hover { color: var(--text); background: var(--accent-soft); }
.qa-modal-quote {
	margin: 12px 16px 0;
	border-left: 3px solid #e88911;
	background: rgba(232, 137, 17, 0.1);
	padding: 5px 8px;
	border-radius: 0 6px 6px 0;
	color: var(--text-2);
	font-size: 0.85em;
	word-break: break-all;
}
.qa-modal-body { overflow: auto; padding: 12px 16px 16px; line-height: var(--line-height); }
.qa-modal-body > :first-child { margin-top: 0.2em; }
.qa-modal-body > :last-child { margin-bottom: 0.2em; }
.qa-modal-body mark.qa-read {
	background: var(--mark-bg);
	color: inherit;
	border-radius: 2px;
	transition: background-color 0.8s var(--ease);
}
.qa-modal-body.qa-read-fade mark.qa-read { background: transparent; }
.qa-wait { color: var(--text-3); display: flex; align-items: center; gap: 7px; padding: 4px 0; }
.qa-pulse { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); animation: qaPulse 1.2s ease-in-out infinite; }
@keyframes qaPulse { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
.qa-wait-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.qa-prog-snippet { min-width: 0; max-width: 55%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-3); opacity: 0.75; font-size: 0.92em; }

/* Quoted selection highlight (orange). */
.content mark.mdp-qa-hl {
	background: rgba(232, 137, 17, 0.35);
	color: inherit;
	padding: 0.05em 0;
	border-bottom: 2px solid rgba(232, 137, 17, 0.7);
	border-radius: 2px;
}
:root[data-theme="dark"] .content mark.mdp-qa-hl { background: rgba(232, 137, 17, 0.42); }

/* Selection interaction: floating ask/revise bar + the shared ask panel. */
.qa-sel-bar {
	position: absolute;
	z-index: 90;
	display: flex;
	align-items: center;
	gap: 6px;
	user-select: none;
	-webkit-user-select: none;
}
.qa-sel-bar[hidden] { display: none; }

.qa-sel-btn {
	appearance: none;
	border: 0;
	background: var(--accent);
	color: #fff;
	font: inherit;
	font-size: 0.78rem;
	font-weight: 600;
	padding: 5px 12px;
	border-radius: 8px;
	cursor: pointer;
	box-shadow: var(--shadow-2);
}
:root[data-theme="dark"] .qa-sel-btn { color: #0e1116; }
.qa-sel-btn:hover { background: var(--accent-hover); }
/* Revise shares the shape but uses the amber of the QA markers. */
.qa-sel-btn.rev { background: #e88911; }
.qa-sel-btn.rev:hover { background: #d67c09; }

.qa-panel {
	position: absolute;
	z-index: 95;
	width: 330px;
	max-width: calc(100vw - 24px);
	background: var(--bg-elev);
	border: 1px solid var(--border);
	border-radius: 12px;
	box-shadow: var(--shadow-2);
	padding: 12px;
	font-size: 0.82rem;
	/* Anchored to the selection button's top-left corner - openPanel() copies selBar's
	   top/left - so the panel grows out of the control the reader just pressed. */
	transform-origin: left top;
	/* Replays every time [hidden] is removed: the display flip from none to block
	   restarts the animation. */
	animation: qa-panel-in 180ms var(--ease) both;
}
.qa-panel-title {
	font-weight: 650;
	font-size: 0.84rem;
	margin-bottom: 8px;
}
/* Stash sits on the left, send/cancel stay right-aligned. */
.qa-panel-actions #qaPanelStash { margin-right: auto; }
.qa-panel-quote {
	border-left: 3px solid #e88911;
	background: rgba(232, 137, 17, 0.1);
	padding: 4px 8px;
	border-radius: 0 6px 6px 0;
	color: var(--text-2);
	margin-bottom: 8px;
	max-height: 3.4em;
	overflow: hidden;
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	word-break: break-all;
}
.qa-panel textarea {
	width: 100%;
	resize: vertical;
	font: inherit;
	font-size: 0.82rem;
	color: var(--text);
	background: var(--bg);
	border: 1px solid var(--border);
	border-radius: 8px;
	padding: 8px 10px;
	outline: none;
}
.qa-panel textarea:focus { border-color: var(--accent); }
.qa-panel-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.qa-panel-actions button {
	appearance: none;
	font: inherit;
	font-size: 0.78rem;
	padding: 5px 14px;
	border-radius: 8px;
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-2);
	cursor: pointer;
}
.qa-panel-actions button:hover { color: var(--text); border-color: var(--text-3); }
.qa-panel-actions button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
:root[data-theme="dark"] .qa-panel-actions button.primary { color: #0e1116; }

/* ---------- stashed queues (topbar) + revision flash ---------- */

.queue-group { display: flex; align-items: center; gap: 6px; }
.queue-group[hidden] { display: none; }
.qbtn {
	appearance: none;
	border: 1px solid var(--border);
	border-radius: 10px;
	background: var(--bg-elev);
	color: var(--text-2);
	font: inherit;
	font-size: 0.78rem;
	height: 34px;
	padding: 0 10px;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	cursor: pointer;
	transition: background-color 0.18s var(--ease), color 0.18s var(--ease), opacity 0.18s var(--ease);
}
.qbtn:hover:not([disabled]) { background: var(--accent-soft); color: var(--text); }
.qbtn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.qbtn[disabled] { opacity: 0.45; cursor: default; }
.qbtn[aria-busy="true"] { opacity: 0.7; }
.qbtn-ico { display: inline-flex; }
.qbtn-ico svg { width: 15px; height: 15px; }
.qbtn-badge {
	min-width: 18px;
	height: 18px;
	padding: 0 5px;
	border-radius: 999px;
	background: var(--accent);
	color: #fff;
	font-size: 0.68rem;
	font-weight: 700;
	line-height: 18px;
	text-align: center;
	font-variant-numeric: tabular-nums;
}
:root[data-theme="dark"] .qbtn-badge { color: #0e1116; }
.qbtn-badge[hidden] { display: none; }

/* Revision completion: touched blocks get an amber wash anchored on the server timestamp. */
:root {
	--rev-bg: rgba(226, 138, 20, 0.16);
	--rev-line: rgba(200, 118, 8, 0.45);
}
:root[data-theme="dark"] {
	--rev-bg: rgba(235, 160, 45, 0.2);
	--rev-line: rgba(235, 160, 45, 0.5);
}
.rev-flash {
	background: var(--rev-bg) !important;
	box-shadow: 0 0 0 2px var(--rev-line) !important;
	border-radius: 6px;
	transition: background-color 0.8s var(--ease), box-shadow 0.8s var(--ease);
}
.rev-flash.rev-fade { background: transparent !important; box-shadow: none !important; }

.rev-toast {
	position: fixed;
	left: 50%;
	bottom: 86px;
	z-index: 80;
	max-width: min(520px, calc(100vw - 32px));
	padding: 9px 16px;
	border-radius: 10px;
	border: 1px solid var(--rev-line);
	background: var(--bg-elev);
	color: var(--text);
	font-size: 0.8rem;
	box-shadow: var(--shadow-2);
	opacity: 0;
	transform: translate(-50%, 8px);
	pointer-events: none;
	transition: opacity 0.22s var(--ease), transform 0.22s var(--ease);
}
.rev-toast.show { opacity: 1; transform: translate(-50%, 0); }
.rev-toast[hidden] { display: none; }

/* Screen-reader-only live region for queue state changes. */
.sr-only {
	position: absolute;
	width: 1px;
	height: 1px;
	margin: -1px;
	padding: 0;
	border: 0;
	overflow: hidden;
	clip: rect(0 0 0 0);
	clip-path: inset(50%);
	white-space: nowrap;
}

/* ---------- document chat (global agent conversation) ---------- */

/* Drawer surface: no radius, no top edge (at ≥1800px the panel sits flush under the top
   bar, whose own border already draws that line), one hairline under the title and one
   above the composer, and the composer pinned to the bottom edge. */
.chat {
	grid-column: 1;
	margin-top: 0;
	--chat-px: 18px;
	display: flex;
	flex-direction: column;
	border: 1px solid var(--border);
	border-top: 0;
	background: var(--bg-elev);
	padding: 16px var(--chat-px);
}
/* Both bands carry a hairline edge to edge, so they cancel the panel inset and hand the
   same amount back as their own horizontal padding. */
.chat-head {
	order: 1;
	margin: 0 calc(var(--chat-px) * -1);
	padding: 0 var(--chat-px) 12px;
	border-bottom: 1px solid var(--border);
}
.chat-title { font-weight: 650; font-size: 0.95rem; }
.chat-list { order: 2; display: flex; flex-direction: column; gap: 20px; padding-top: 16px; }
/* Empty state carries the panel on its own: icon + one line, centred in the space left. */
.chat-empty {
	margin: auto;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10px;
	padding: 24px 8px;
	color: var(--text-3);
	font-size: 0.86rem;
	text-align: center;
}
/* The empty state is hidden with the [hidden] attribute once a turn exists, and the UA
   rule for that is outranked by any author display - so restate the intent here. */
.chat-empty[hidden] { display: none; }
.chat-empty-icon { display: inline-flex; opacity: 0.45; }
.chat-empty-icon svg { width: 22px; height: 22px; }
/* Reversed timeline: the list reads newest first, every turn keeps its own anchor. */
.chat-turn {
	display: flex;
	flex-direction: column;
	gap: 14px;
	padding-bottom: 20px;
	border-bottom: 1px solid var(--border-soft);
}
.chat-turn:last-child { padding-bottom: 0; border-bottom: 0; }
/* A turn arriving while the reader is looking at the conversation: 200ms rise so the new
   content does not simply appear between two reads. Boot hydration passes quiet=true and
   skips the class, because .article's own rise is already fading the whole list in. */
.chat-turn.chat-enter { animation: chat-turn-in 200ms var(--ease) both; }
/* Questions retain a crisp outline; agent replies use typography and whitespace
   alone. Neither row has a background, keeping the conversation quiet and readable. */
.chat-row {
	display: flex;
	flex-direction: column;
	gap: 7px;
	width: 100%;
}
.chat-row.you {
	padding: 12px 14px;
	background: transparent;
	border: 1px solid var(--text);
	border-radius: 8px;
}
.chat-row.agent {
	padding: 0 2px;
	background: transparent;
	border: 0;
}
.chat-meta { display: flex; align-items: baseline; gap: 8px; font-size: 0.72rem; color: var(--text-3); }
.chat-role {
	display: inline-block;
	font-size: 0.72rem;
	font-weight: 650;
	line-height: 1.6;
}
.chat-role.you { color: var(--text); }
.chat-role.agent { color: var(--text-2); }
/* The body carries the .content class for rendered Markdown, so the article's typography
   (headings, lists, quotes, inline code, .code-block, tables, mermaid) applies there
   without copying any of it. */
.chat-body { font-size: 0.93em; word-break: break-word; }
.chat-body.content.chat-answer-enter { animation: chat-answer-in 160ms var(--ease) both; }
.chat-body > :first-child { margin-top: 0.2em; }
.chat-body > :last-child { margin-bottom: 0.2em; }
/* Plain-text fallback when the server sent no questionHtml; keeps the old bubble line breaks. */
.chat-plain { white-space: pre-wrap; }
/* Rendered headings inside a row show no article anchor icon. */
.chat-body .heading-anchor { display: none; }
/* block:"start" scrolls this area's top edge into view; keep it clear of the sticky topbar. */
.chat { scroll-margin-top: calc(var(--topbar-h) + 16px); }
/* Composer: two rows — field + Send, then the shortcut hint. The field is borderless; the
   band's top hairline is the only edge, and it turns accent while the field has focus. */
.chat-input {
	order: 3;
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	gap: 6px 8px;
	align-items: end;
	margin: 16px calc(var(--chat-px) * -1) 0;
	padding: 12px var(--chat-px) 0;
	border-top: 1px solid var(--border);
}
.chat-input:focus-within { border-top-color: var(--accent); }
.chat-input textarea {
	grid-column: 1;
	grid-row: 1;
	resize: none;
	min-height: 3.6em;
	font: inherit;
	font-size: 0.82rem;
	line-height: 1.6;
	color: var(--text);
	background: transparent;
	border: 0;
	padding: 2px 0;
	outline: none;
}
.chat-input button {
	grid-column: 2;
	grid-row: 1;
	appearance: none;
	font: inherit;
	font-size: 0.78rem;
	padding: 6px 14px;
	border-radius: 0;
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-2);
	cursor: pointer;
}
.chat-input button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
:root[data-theme="dark"] .chat-input button.primary { color: #0e1116; }
.chat-hint { grid-column: 1 / -1; grid-row: 2; font-size: 0.72rem; color: var(--text-3); }

/* Pointer-type gate: on touch these selectors fire on tap and stay latched until the next
   tap, which reads as "stuck". Motion and row tint are hover-only affordances, so they
   only exist on devices that can actually hover. Colour-only hovers elsewhere (copy button,
   QA buttons, "more" link) are left alone on purpose - a latched colour is not a latched
   position, and gating them would mean touching a dozen more rules for no visible gain. */
@media (hover: hover) and (pointer: fine) {
	.toc-link:hover { color: var(--text); transform: translateX(2px); }
	.to-top:hover { color: var(--accent); transform: translateY(-2px); }
	.content tbody tr:hover { background: var(--accent-soft); }
}

/* ---------- responsive ---------- */

@media (min-width: 1800px) {
	/* Keep the article/TOC grid unchanged: the chat fills the blank right margin,
	   flush with the content top and the viewport's bottom/right edges. */
	:root { --chat-w: min(480px, calc(50vw - 580px)); }
	.chat {
		position: fixed;
		top: var(--topbar-h);
		right: 0;
		bottom: 0;
		width: var(--chat-w);
		max-height: none;
		margin: 0;
		display: flex;
		flex-direction: column;
		z-index: 20;
	}
	.chat-head, .chat-input { flex-shrink: 0; }
	/* The composer owns the bottom edge here, so the timeline runs bottom-up: the newest turn
	   sits next to the input and reading upwards walks back in time. Inline (< 1800px) keeps
	   the natural newest-first order because the composer sits above the list there. */
	.chat-list {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		/* The timeline's scrollbar belongs against the panel edge, with the panel's own padding
		   between it and the text. Left alone the gutter is carved out of the content column, so
		   the thumb sits on the last character of every line. Pulling the scroller 10px into the
		   padding and handing the same 10px back as its own padding moves the bar out without
		   narrowing a single turn card. */
		margin-right: -10px;
		padding-right: 10px;
		flex-direction: column-reverse;
	}
	/* Reversed flow puts the newest turn (DOM head) at the bottom, where the composer's own
	   hairline already separates the list from the input - so that turn drops its divider. */
	.chat-list > .chat-turn:first-child { padding-bottom: 0; border-bottom: 0; }
	/* The drawer owns the bottom-right corner - the composer's Send button sits there. A
	   floating back-to-top over the panel would cover it, so the button keeps to the
	   article's gutter, one gap left of the drawer. */
	.to-top { right: calc(var(--chat-w) + 28px); }
}

/* Below the drawer breakpoint the panel sits in the flow under the article, where a
   composer pinned to the bottom edge lands a screenful away from the title the reader
   just read. It moves up under that heading instead: type at the top, then read the
   timeline downwards (it is already newest-first), with the hairline flipped to the
   composer's own bottom edge. */
@media (max-width: 1799px) {
	.chat-input {
		order: 2;
		margin: 12px calc(var(--chat-px) * -1) 0;
		padding: 0 var(--chat-px) 12px;
		border-top: 0;
		border-bottom: 1px solid var(--border);
	}
	.chat-input:focus-within { border-bottom-color: var(--accent); }
	.chat-list { order: 3; }
}

@media (max-width: 1279px) {
	/* Keep every control reachable without pushing the page wider than the viewport:
	   the controls become one horizontal strip, the brand keeps at least 28%. The
	   settings gear sits outside the strip, so its share is capped at 68%. */
	.controls {
		flex: 0 1 auto;
		min-width: 0;
		max-width: 68%;
		overflow-x: auto;
		overflow-y: hidden;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
	}
	.controls::-webkit-scrollbar { display: none; }
}

@media (max-width: 1080px) {
	.layout { grid-template-columns: minmax(0, 1fr); gap: 0; padding-top: 28px; }
	.toc { display: none; }
	.chat { margin-top: 32px; }
	.article { max-width: 100%; }
	/* Single column and full width: trim the card padding so the text is not pinched. */
	.content { padding: 28px 24px; }
	.layout.with-qa .qa-rail { display: none; }
	/* Queue buttons drop their label: icon + badge keep a 32px tap target. */
	.qbtn { min-width: 32px; padding: 0 7px; justify-content: center; }
	.qbtn-label { display: none; }
}
@media (max-width: 720px) {
	.topbar-inner { padding: 0 14px; gap: 10px; }
	.layout { padding: 20px 16px 96px; }
	.brand-mark { display: none; }
	.doc-sub { display: none; }
	.doc-cwd { max-width: 62%; }
	.doc-cwd-label { display: none; }
	.content h1 { font-size: 1.72em; }
	/* Small screens: the card padding matches the layout gutter so no double inset. */
	.content { padding: 20px 16px; }
	.heading-anchor { display: none; }
	.to-top { right: 16px; bottom: 16px; }
	.chat { --chat-px: 14px; padding: 14px; }
	/* The ask panel becomes a bottom drawer; openPanel clears the inline top/left. */
	.qa-panel {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		top: auto;
		width: auto;
		max-width: none;
		max-height: 72vh;
		overflow-y: auto;
		overscroll-behavior: contain;
		border-radius: 14px 14px 0 0;
		padding: 12px 14px calc(12px + env(safe-area-inset-bottom));
		box-shadow: 0 -10px 28px rgba(0, 0, 0, 0.18);
		/* A solid drawer slides; fading it against the page only muddies the surface. */
		animation: qa-panel-drawer-in 250ms var(--ease-drawer) both;
	}
	/* A 290px popover anchored to a gear near the right edge would overflow a phone:
	   it spans the viewport instead. It must stay position:absolute, never fixed -
	   .topbar carries backdrop-filter, which makes it the containing block for fixed
	   descendants, so a fixed panel would resolve against the 60px bar, not the view. */
	.settings-panel {
		left: auto;
		right: 0;
		width: calc(100vw - 28px);
		max-width: none;
		max-height: 70dvh;
	}
	.qa-sel-btn { min-height: 38px; padding: 8px 14px; }
	.rev-toast { bottom: 14px; }
}

@media (prefers-reduced-motion: reduce) {
	html { scroll-behavior: auto; }

	/* Floor: nothing travels and nothing lingers. Keep this as the default for anything
	   not explicitly restored below - an unknown element must never move. */
	*, *::before, *::after {
		animation-duration: 0.01ms !important;
		animation-iteration-count: 1 !important;
		animation-delay: 0s !important;
		transition-duration: 0.01ms !important;
	}

	/* Restore only what carries meaning: a 200ms opacity fade that says "this appeared /
	   disappeared". No position change - that is what causes discomfort. */
	.toast, .rev-toast, .to-top {
		transition: opacity 0.2s ease !important;
	}
	.chat-body.content.chat-answer-enter {
		animation: chat-answer-in 160ms var(--ease) both !important;
	}

	/* Pure-opacity "still working" indicators: zero motion, they must keep pulsing. */
	.content pre.mermaid[data-status="loading"] {
		animation: mmdPulse 1.3s ease-in-out infinite !important;
	}
	.qa-pulse {
		animation: qaPulse 1.2s ease-in-out infinite !important;
	}
}

@media print {
	.content .mermaid-rendered.mermaid-enter { animation: none; }
	.progress, .topbar, .toc, .to-top, .toast, .copy-btn, .heading-anchor, .qa-rail, .qa-sel-btn, .qa-panel, .chat-input { display: none !important; }
	body { background: #fff; color: #000; }
	.layout { display: block; padding: 0; }
	.content, .toc { --card-bg: transparent; --card-border: 0; --card-shadow: none; --card-radius: 0; --card-pad: 0; --toc-pad: 0; }
	.chat { position: static; width: auto; max-height: none; margin-top: 32px; border: 0; padding: 0; background: none; }
	.chat-list { overflow: visible; }
	.code-block { break-inside: avoid; }
	.qa-sel-bar, .queue-group, .rev-toast, .sr-only, .media-actions, .media-modal { display: none !important; }
	.rev-flash { background: none !important; box-shadow: none !important; }
}
`;

/**
 * Offline runtime of the exported file: injected as a standalone <script> into
 * the clone at export time. It takes over theme/background/font-size/line-height,
 * code copy and back-to-top so the export looks like the preview at export time.
 *
 * Hard constraints (see docs/web-export-plan.md §5 R1/R8): no backticks, no ${},
 * no regex escapes and never a `</script>` sequence in the body; PAGE_JS injects
 * it through JSON.stringify + \u003c replacement. Deliberately no localStorage
 * and no network requests — opening the export offline must not touch the online
 * preview's user prefs.
 */
const EXPORT_JS = `
(function () {
	"use strict";
	var root = document.documentElement;
	// Frozen UI copy of the export, written by buildExportDocument as a data
	// attribute so the snapshot never needs the online i18n bundle at runtime.
	var T = {};
	try { T = JSON.parse(root.getAttribute("data-export-i18n") || "{}"); } catch (e) { T = {}; }
	var toastEl = document.getElementById("toast");
	var toastTimer = null;
	function toast(msg) {
		if (!toastEl) return;
		toastEl.textContent = msg;
		toastEl.classList.add("show");
		if (toastTimer) clearTimeout(toastTimer);
		toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 1800);
	}

	/* ---------- offline snapshot badge ----------
	   The static HTML already carries the badge written at export time (correct
	   without JS); rewrite it here from the frozen timestamp so it stays the
	   export's identity marker and follows the frozen locale. */

	function snapshotTime() {
		var at = parseInt(root.getAttribute("data-exported-at") || "", 10);
		var t = new Date(isFinite(at) && at > 0 ? at : Date.now());
		try { return t.toLocaleString(T.locale, { hour12: false }); } catch (e) { return t.toString(); }
	}
	var pillText = document.querySelector("#livePill .live-text");
	if (pillText) pillText.textContent = (T.exportBadge || "") + snapshotTime();

	/* ---------- theme / reading background: only touch the DOM and CSS variables ---------- */

	function markActive(attr, value) {
		var btns = document.querySelectorAll("[" + attr + "]");
		for (var i = 0; i < btns.length; i++) {
			var on = btns[i].getAttribute(attr) === value;
			btns[i].classList.toggle("active", on);
			btns[i].setAttribute("aria-pressed", on ? "true" : "false");
		}
	}
	function resolveTheme(pref) {
		if (pref === "light" || pref === "dark") return pref;
		return (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
	}
	function applyTheme(pref) {
		root.setAttribute("data-theme-pref", pref);
		root.setAttribute("data-theme", resolveTheme(pref));
		markActive("data-theme-set", pref);
		// The export has no mermaid runtime: after a theme switch the SVG colors
		// stay at the snapshot theme (known limitation).
		if (document.querySelector(".mermaid-rendered svg")) toast(T.exportMermaidThemeToast);
	}
	function applyBg(pref) {
		root.setAttribute("data-bg", pref);
		markActive("data-bg-set", pref);
	}
	document.addEventListener("click", function (e) {
		var t = e.target;
		while (t && t !== document) {
			if (t.getAttribute) {
				if (t.getAttribute("data-theme-set")) { applyTheme(t.getAttribute("data-theme-set")); return; }
				if (t.getAttribute("data-bg-set")) { applyBg(t.getAttribute("data-bg-set")); return; }
			}
			t = t.parentNode;
		}
	});
	// Sync frozen values into button state: highlight the current theme/background when
	// the export opens (both were frozen to concrete light/dark values at export time).
	markActive("data-theme-set", root.getAttribute("data-theme-pref") || "system");
	markActive("data-bg-set", root.getAttribute("data-bg") || "white");

	/* ---------- settings popover (the snapshot keeps the same panel) ---------- */

	var settingsWrap = document.getElementById("settingsWrap");
	var settingsBtn = document.getElementById("settingsBtn");
	var settingsPanel = document.getElementById("settingsPanel");
	var settingsClose = document.getElementById("settingsClose");
	function setSettingsOpen(open) {
		if (!settingsPanel || !settingsBtn) return;
		if (open) settingsPanel.removeAttribute("hidden");
		else settingsPanel.setAttribute("hidden", "");
		settingsBtn.setAttribute("aria-expanded", open ? "true" : "false");
		if (settingsWrap) settingsWrap.setAttribute("data-open", open ? "1" : "0");
	}
	if (settingsBtn && settingsPanel) {
		settingsBtn.addEventListener("click", function () { setSettingsOpen(settingsPanel.hasAttribute("hidden")); });
		if (settingsClose) settingsClose.addEventListener("click", function () { setSettingsOpen(false); settingsBtn.focus(); });
		document.addEventListener("pointerdown", function (e) {
			if (settingsPanel.hasAttribute("hidden")) return;
			if (settingsWrap && settingsWrap.contains(e.target)) return;
			setSettingsOpen(false);
		});
		document.addEventListener("keydown", function (e) {
			if (e.key !== "Escape" || settingsPanel.hasAttribute("hidden")) return;
			e.preventDefault();
			setSettingsOpen(false);
			settingsBtn.focus();
		});
	}

	/* ---------- font size / line height (clamping semantics match the online version) ---------- */

	var scale = parseFloat(root.style.getPropertyValue("--font-scale") || "");
	if (!isFinite(scale) || scale <= 0) scale = 1;
	var fontValue = document.getElementById("fontValue");
	function setScale(v) {
		scale = Math.min(1.6, Math.max(0.7, Math.round(v * 100) / 100));
		root.style.setProperty("--font-scale", String(scale));
		if (fontValue) fontValue.textContent = Math.round(scale * 100) + "%";
	}
	var LINE_MIN = 1.4, LINE_MAX = 2.2, LINE_STEP = 0.15, LINE_DEFAULT = 1.75;
	var lineHeight = parseFloat(root.style.getPropertyValue("--line-height") || "");
	if (!isFinite(lineHeight) || lineHeight <= 0) lineHeight = LINE_DEFAULT;
	var lineHeightValue = document.getElementById("lineHeightValue");
	function setLineHeight(v) {
		lineHeight = Math.min(LINE_MAX, Math.max(LINE_MIN, Math.round(v * 100) / 100));
		root.style.setProperty("--line-height", String(lineHeight));
		if (lineHeightValue) lineHeightValue.textContent = lineHeight.toFixed(2);
	}
	var fontMinus = document.getElementById("fontMinus");
	var fontPlus = document.getElementById("fontPlus");
	var lineMinus = document.getElementById("lineHeightMinus");
	var linePlus = document.getElementById("lineHeightPlus");
	if (fontMinus) fontMinus.addEventListener("click", function () { setScale(scale - 0.1); });
	if (fontPlus) fontPlus.addEventListener("click", function () { setScale(scale + 0.1); });
	if (fontValue) {
		fontValue.addEventListener("click", function () { setScale(1); });
		fontValue.style.cursor = "pointer";
		fontValue.title = T.resetDefault;
	}
	if (lineMinus) lineMinus.addEventListener("click", function () { setLineHeight(lineHeight - LINE_STEP); });
	if (linePlus) linePlus.addEventListener("click", function () { setLineHeight(lineHeight + LINE_STEP); });
	if (lineHeightValue) {
		lineHeightValue.addEventListener("click", function () { setLineHeight(LINE_DEFAULT); });
		lineHeightValue.style.cursor = "pointer";
		lineHeightValue.title = T.resetDefault;
	}

	/* ---------- code copy (file:// may reject the clipboard API; execCommand fallback) ---------- */

	function legacyCopy(text) {
		var ta = document.createElement("textarea");
		ta.value = text;
		ta.setAttribute("readonly", "readonly");
		ta.style.position = "fixed";
		ta.style.top = "-1000px";
		ta.style.opacity = "0";
		document.body.appendChild(ta);
		ta.select();
		var ok = false;
		try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
		document.body.removeChild(ta);
		return ok;
	}
	function onCopy(e) {
		var btn = e.currentTarget;
		var block = btn.closest ? btn.closest(".code-block") : null;
		var pre = block ? block.querySelector("pre") : null;
		if (!pre) return;
		var text = pre.innerText;
		var done = function () {
			btn.textContent = T.copyDone;
			btn.classList.add("done");
			toast(T.copyToast);
			setTimeout(function () { btn.textContent = T.copyBtn; btn.classList.remove("done"); }, 1600);
		};
		var failed = function () { toast(T.copyFailToast); };
		if (navigator.clipboard && navigator.clipboard.writeText) {
			navigator.clipboard.writeText(text).then(done, function () {
				if (legacyCopy(text)) done(); else failed();
			});
		} else if (legacyCopy(text)) {
			done();
		} else {
			failed();
		}
	}
	var copyBtns = document.querySelectorAll(".copy-btn");
	for (var ci = 0; ci < copyBtns.length; ci++) copyBtns[ci].addEventListener("click", onCopy);

	/* ---------- back to top + sticky shadow (no scroll-spy; static snapshot semantics) ---------- */

	var toTop = document.getElementById("toTop");
	var topbar = document.getElementById("topbar");
	if (toTop) toTop.addEventListener("click", function () {
		var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
	});
	function onScroll() {
		var y = window.pageYOffset || root.scrollTop || 0;
		if (toTop) toTop.classList.toggle("show", y > 600);
		if (topbar) topbar.classList.toggle("scrolled", y > 8);
	}
	window.addEventListener("scroll", onScroll, { passive: true });
	onScroll();
})();
`;

const PAGE_JS = `
(function () {
	"use strict";
	var DOC = window.__MDP__ || {};
	var root = document.documentElement;
	var motionPreference = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
	function motionOK() { return !motionPreference || !motionPreference.matches; }

	/* ---------- i18n: UI language + localized strings ---------- */

	// Full bilingual bundle injected by the server; the effective language comes
	// from THEME_BOOT (localStorage > server hint) so an in-page choice survives.
	var BUNDLE = DOC.i18n || {};
	var lang = root.dataset.mdpLang || DOC.lang || "en";
	if (lang !== "en" && lang !== "zh") lang = "en";
	var T = BUNDLE[lang] || BUNDLE.en || {};
	var liveState = "live";   // remembered so the live pill can be retranslated

	// Re-render every static localized element that carries a data-i18n* anchor.
	function applyStaticStrings() {
		var els = document.querySelectorAll("[data-i18n]");
		for (var i = 0; i < els.length; i++) els[i].textContent = T[els[i].getAttribute("data-i18n")] || "";
		var attrs = [["data-i18n-title", "title"], ["data-i18n-aria", "aria-label"], ["data-i18n-placeholder", "placeholder"]];
		for (var a = 0; a < attrs.length; a++) {
			var list = document.querySelectorAll("[" + attrs[a][0] + "]");
			for (var j = 0; j < list.length; j++) {
				var k = list[j].getAttribute(attrs[a][0]);
				list[j].setAttribute(attrs[a][1], T[k] || "");
			}
		}
		// The workspace badge composes its own aria-label, so a language switch has to redo it.
		refreshCwdAria();
	}

	function markLangActive() {
		var btns = document.querySelectorAll("[data-lang-set]");
		for (var i = 0; i < btns.length; i++) {
			var on = btns[i].getAttribute("data-lang-set") === lang;
			btns[i].classList.toggle("active", on);
			btns[i].setAttribute("aria-pressed", on ? "true" : "false");
		}
	}

	// Switch the whole page to the requested language: static chrome, dynamic
	// chrome, QA cards, <html lang> and the document-title suffix.
	function applyLang(next) {
		if (next !== "en" && next !== "zh") return;
		lang = next;
		T = BUNDLE[lang] || BUNDLE.en || {};
		root.dataset.mdpLang = lang;
		root.setAttribute("lang", T.htmlLang || (lang === "zh" ? "zh-CN" : "en"));
		applyStaticStrings();
		setLive(liveState);
		fontValue.title = T.resetDefault;
		lineHeightValue.title = T.resetDefault;
		refreshModeHint();
		var copyBtns = document.querySelectorAll(".copy-btn");
		for (var i = 0; i < copyBtns.length; i++) {
			copyBtns[i].textContent = copyBtns[i].classList.contains("done") ? T.copyDone : T.copyBtn;
		}
		for (var id in qaState) {
			if (Object.prototype.hasOwnProperty.call(qaState, id)) {
				var card = qaRail.querySelector('.qa-card[data-qa="' + id + '"]');
				if (card) { card.innerHTML = cardInnerHtml(qaState[id]); updateCardClamp(card); }
			}
		}
		layoutQaCards();
		// Rebuild every chat turn so dynamic copy (sender labels, waiting text, timestamps) follows the new language.
		var chatTurns = chatList ? chatList.querySelectorAll(".chat-turn") : [];
		for (var ct = 0; ct < chatTurns.length; ct++) {
			var chatTurnId = chatTurns[ct].getAttribute("data-chat");
			if (chatTurnId && chatState[chatTurnId]) {
				chatTurns[ct].innerHTML = chatTurnInnerHtml(chatState[chatTurnId]);
				enhanceChatTurn(chatTurns[ct]);
			}
		}
		markLangActive();
		// QA cards and chat turns were rebuilt from answerHtml above; re-apply the
		// language to content-level anchors (e.g. admonition titles inside replies).
		applyStaticStrings();
		qrender();
		var titleEl = document.getElementById("docTitle");
		if (titleEl) document.title = titleEl.textContent + " \\u00b7 " + (T.titleSuffix || "Markdown Preview");
	}

	// In-page language switch. The choice is remembered in localStorage (mdp.lang)
	// and, per contract, wins over the language pushed by the server over SSE.
	document.addEventListener("click", function (e) {
		var t = e.target;
		while (t && t !== document) {
			if (t.getAttribute && t.getAttribute("data-lang-set")) {
				var v = t.getAttribute("data-lang-set");
				try { localStorage.setItem("mdp.lang", v); } catch (err) {}
				applyLang(v);
				return;
			}
			t = t.parentNode;
		}
	});

	/* ---------- auth failure (the server rejects a missing/invalid token) ---------- */

	// Auth copy is inline: page.ts must stay free of non-ASCII literals (the
	// scripts/page-i18n-check.mjs gate asserts that) and page-i18n.ts has no key
	// for it yet. tx() prefers a future STRINGS key named exactly like these
	// fields and only falls back to this dict; the zh side spells CJK as unicode
	// escapes so this source file and the emitted inline script stay pure ASCII.
	var AUTH_TEXT = {
		en: {
			authFailToast: "Authentication failed: the token in this link is invalid or has expired",
			authFailLiveText: "Auth failed",
			authFailLiveTitle: "The access token was rejected; reopen the preview from pi for a fresh link",
		},
		zh: {
			authFailToast: "\\u9274\\u6743\\u5931\\u8d25\\uff1a\\u94fe\\u63a5\\u4e2d\\u7684 token \\u65e0\\u6548\\u6216\\u5df2\\u8fc7\\u671f",
			authFailLiveText: "\\u9274\\u6743\\u5931\\u8d25",
			authFailLiveTitle: "\\u8bbf\\u95ee\\u53d7\\u9650\\uff1atoken \\u88ab\\u62d2\\u7edd\\uff0c\\u8bf7\\u4ece pi \\u91cd\\u65b0\\u6253\\u5f00\\u9884\\u89c8\\u9875\\u9762\\u83b7\\u53d6\\u65b0\\u94fe\\u63a5",
		},
	};

	// STRINGS first (so a later page-i18n.ts key wins without touching this file),
	// inline dict second; reads the current lang so an in-page switch re-translates.
	function tx(key) {
		if (T[key]) return T[key];
		var pack = lang === "zh" ? AUTH_TEXT.zh : AUTH_TEXT.en;
		return pack[key] || "";
	}
	function isAuthStatus(s) { return s === 401 || s === 403; }

	// Sticky by design: one clear message beats one toast per failing request, and a
	// rejected token cannot become valid again without reopening the link.
	var authFailed = false;
	function authFail() {
		if (authFailed) return;
		authFailed = true;
		setLive("auth");
		toast(tx("authFailToast"));
	}
	function markAuthFromResponse(res) {
		if (res && isAuthStatus(res.status)) { authFail(); return true; }
		return false;
	}

	// probeAuth: one short GET on the SSE endpoint, aborted right after the headers.
	// EventSource error events carry no status code, so this is the only way to tell
	// a rejected token (401/403) from a transient disconnect on a fatal connection.
	function probeAuth() {
		if (!window.fetch || !window.AbortController) { authFail(); return; }
		var ctrl = new AbortController();
		fetch(DOC.updateUrl, { signal: ctrl.signal }).then(function (res) {
			ctrl.abort();
			if (isAuthStatus(res.status)) authFail(); else setLive("down");
		}).catch(function () {
			setLive("down");   // a network error is not an auth error
		});
	}

	/* ---------- user-level prefs (server-side, cross-session) ---------- */

	var prefsUrl = DOC.prefsUrl || "";
	var prefsTimer = null;
	var prefsPending = null;
	function flushPrefs() {
		if (prefsTimer) { clearTimeout(prefsTimer); prefsTimer = null; }
		if (!prefsPending || !prefsUrl) return;
		var body = JSON.stringify(prefsPending);
		prefsPending = null;
		try {
			if (window.fetch) {
				window.fetch(prefsUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: body, keepalive: true })
					.then(function (res) { markAuthFromResponse(res); })
					.catch(function () {});
			} else if (navigator.sendBeacon) {
				navigator.sendBeacon(prefsUrl, new Blob([body], { type: "application/json" }));
			}
		} catch (e) { /* prefs persistence is best-effort and must not block interaction */ }
	}
	function savePrefs(patch) {
		if (!prefsUrl) return;
		prefsPending = prefsPending || {};
		for (var k in patch) {
			if (Object.prototype.hasOwnProperty.call(patch, k)) prefsPending[k] = patch[k];
		}
		if (!prefsTimer) prefsTimer = setTimeout(flushPrefs, 250);
	}
	window.addEventListener("pagehide", flushPrefs);

	/* ---------- theme ---------- */

	var themePref = root.dataset.themePref || "system";
	function resolveTheme(pref) {
		if (pref === "system") {
			return (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
		}
		return pref;
	}
	function applyTheme(pref, persist) {
		themePref = pref;
		root.dataset.themePref = pref;
		root.dataset.theme = resolveTheme(pref);
		if (persist !== false) {
			try { localStorage.setItem("mdp.theme", pref); } catch (e) {}
			savePrefs({ theme: pref });
		}
		var btns = document.querySelectorAll("[data-theme-set]");
		for (var i = 0; i < btns.length; i++) {
			var on = btns[i].getAttribute("data-theme-set") === pref;
			btns[i].classList.toggle("active", on);
			btns[i].setAttribute("aria-pressed", on ? "true" : "false");
		}
		// Re-render already rendered mermaid diagrams for the new theme (see the mermaid section).
		rerenderMermaidForTheme();
	}
	document.addEventListener("click", function (e) {
		var t = e.target;
		while (t && t !== document) {
			if (t.getAttribute && t.getAttribute("data-theme-set")) {
				applyTheme(t.getAttribute("data-theme-set"), true);
				return;
			}
			t = t.parentNode;
		}
	});
	if (window.matchMedia) {
		var mq = window.matchMedia("(prefers-color-scheme: dark)");
		var onScheme = function () { if (themePref === "system") applyTheme("system", false); };
		if (mq.addEventListener) mq.addEventListener("change", onScheme);
		else if (mq.addListener) mq.addListener(onScheme);
	}
	applyTheme(themePref, false);

	/* ---------- reading background ---------- */

	var bgPref = root.dataset.bg || "white";
	function applyBg(pref, persist) {
		bgPref = pref;
		root.dataset.bg = pref;
		if (persist !== false) {
			try { localStorage.setItem("mdp.bg", pref); } catch (e) {}
			savePrefs({ bg: pref });
		}
		var dots = document.querySelectorAll("[data-bg-set]");
		for (var i = 0; i < dots.length; i++) {
			var on = dots[i].getAttribute("data-bg-set") === pref;
			dots[i].classList.toggle("active", on);
			dots[i].setAttribute("aria-pressed", on ? "true" : "false");
		}
	}
	document.addEventListener("click", function (e) {
		var t = e.target;
		while (t && t !== document) {
			if (t.getAttribute && t.getAttribute("data-bg-set")) {
				applyBg(t.getAttribute("data-bg-set"), true);
				return;
			}
			t = t.parentNode;
		}
	});
	applyBg(bgPref, false);

	/* ---------- font size ---------- */

	var scale = parseFloat(root.style.getPropertyValue("--font-scale") || "1");
	if (!isFinite(scale) || scale <= 0) scale = 1;
	var fontValue = document.getElementById("fontValue");
	function setScale(v) {
		scale = Math.min(1.6, Math.max(0.7, Math.round(v * 100) / 100));
		root.style.setProperty("--font-scale", String(scale));
		try { localStorage.setItem("mdp.scale", String(scale)); } catch (e) {}
		savePrefs({ scale: scale });
		fontValue.textContent = Math.round(scale * 100) + "%";
		layoutQaCards();
		updateAllQaClamp();
	}
	document.getElementById("fontMinus").addEventListener("click", function () { setScale(scale - 0.1); });
	document.getElementById("fontPlus").addEventListener("click", function () { setScale(scale + 0.1); });
	fontValue.addEventListener("click", function () { setScale(1); });
	fontValue.style.cursor = "pointer";
	fontValue.title = T.resetDefault;
	// The initial setScale call is deferred to the boot phase, where the Q&A
	// section's variables (qaRail etc.) are already assigned; otherwise
	// setScale -> layoutQaCards would run before qaRail exists (it has its own guard).

	/* ---------- line height ---------- */

	var LINE_MIN = 1.4, LINE_MAX = 2.2, LINE_STEP = 0.15, LINE_DEFAULT = 1.75;
	var lineHeightValue = document.getElementById("lineHeightValue");
	var lineHeight = parseFloat(root.style.getPropertyValue("--line-height") || String(LINE_DEFAULT));
	if (!isFinite(lineHeight) || lineHeight <= 0) lineHeight = LINE_DEFAULT;
	// setLineHeight is self-contained (no dependency on layoutQaCards), so calling it before boot is safe.
	function setLineHeight(v) {
		lineHeight = Math.min(LINE_MAX, Math.max(LINE_MIN, Math.round(v * 100) / 100));
		root.style.setProperty("--line-height", String(lineHeight));
		try { localStorage.setItem("mdp.lineHeight", String(lineHeight)); } catch (e) {}
		savePrefs({ lineHeight: lineHeight });
		lineHeightValue.textContent = lineHeight.toFixed(2);
	}
	document.getElementById("lineHeightMinus").addEventListener("click", function () { setLineHeight(lineHeight - LINE_STEP); });
	document.getElementById("lineHeightPlus").addEventListener("click", function () { setLineHeight(lineHeight + LINE_STEP); });
	lineHeightValue.addEventListener("click", function () { setLineHeight(LINE_DEFAULT); });
	lineHeightValue.style.cursor = "pointer";
	lineHeightValue.title = T.resetDefault;

	/* ---------- message mode (how the Agent receives what this page sends) ---------- */

	// The server renders the persisted value and is the only source of truth: the effect
	// lives server-side (deliverAs), so a localStorage mirror could show a mode the next
	// delivery will not honour. Anything unexpected falls back to the product default.
	var MODE_FOLLOW_UP = "followUp", MODE_STEER = "steer";
	var modePref = root.getAttribute("data-msg-mode") === MODE_STEER ? MODE_STEER : MODE_FOLLOW_UP;
	var modeGroup = document.getElementById("modeGroup");
	var modeHint = document.getElementById("modeHint");
	function modeHintText(which) {
		return (which === MODE_STEER ? T.modeHintSteer : T.modeHintFollowUp) || "";
	}
	function refreshModeHint() {
		if (!modeHint) return;
		modeHint.textContent = modeHintText(modePref);
	}
	function applyMessageMode(which, persist) {
		modePref = which === MODE_STEER ? MODE_STEER : MODE_FOLLOW_UP;
		root.setAttribute("data-msg-mode", modePref);
		if (persist !== false) savePrefs({ messageMode: modePref });
		var btns = modeGroup ? modeGroup.querySelectorAll("[data-mode-set]") : [];
		for (var i = 0; i < btns.length; i++) {
			var on = btns[i].getAttribute("data-mode-set") === modePref;
			btns[i].classList.toggle("active", on);
			btns[i].setAttribute("aria-checked", on ? "true" : "false");
			btns[i].setAttribute("tabindex", on ? "0" : "-1");
		}
		refreshModeHint();
	}
	function modeSelect(index) {
		var btns = modeGroup ? modeGroup.querySelectorAll("[data-mode-set]") : [];
		if (!btns.length) return;
		var i = index < 0 ? btns.length - 1 : index % btns.length;
		applyMessageMode(btns[i].getAttribute("data-mode-set"), true);
		btns[i].focus();
	}
	function modeStep(dir) {
		var btns = modeGroup ? modeGroup.querySelectorAll("[data-mode-set]") : [];
		if (!btns.length) return;
		var cur = 0;
		for (var i = 0; i < btns.length; i++) if (btns[i].getAttribute("aria-checked") === "true") cur = i;
		modeSelect((cur + dir + btns.length) % btns.length);
	}
	if (modeGroup) {
		// Radio-group keyboard contract: arrows move AND select (selection follows focus),
		// Home/End jump to the edges. Space and Enter stay native (they fire click).
		modeGroup.addEventListener("keydown", function (e) {
			var k = e.key;
			if (k === "ArrowRight" || k === "ArrowDown") { e.preventDefault(); modeStep(1); }
			else if (k === "ArrowLeft" || k === "ArrowUp") { e.preventDefault(); modeStep(-1); }
			else if (k === "Home") { e.preventDefault(); modeSelect(0); }
			else if (k === "End") { e.preventDefault(); modeSelect(-1); }
		});
	}
	document.addEventListener("click", function (e) {
		var t = e.target;
		while (t && t !== document) {
			if (t.getAttribute && t.getAttribute("data-mode-set")) {
				applyMessageMode(t.getAttribute("data-mode-set"), true);
				return;
			}
			t = t.parentNode;
		}
	});
	applyMessageMode(modePref, false);

	/* ---------- settings popover ---------- */

	// Every per-page display preference lives behind one gear. The panel is not modal:
	// a change previews live, so it stays open until an outside press, Escape or the
	// close button dismisses it - a reader tunes theme and type scale in one visit.
	var settingsWrap = document.getElementById("settingsWrap");
	var settingsBtn = document.getElementById("settingsBtn");
	var settingsPanel = document.getElementById("settingsPanel");
	var settingsClose = document.getElementById("settingsClose");

	function setSettingsOpen(open, opts) {
		if (!settingsPanel || !settingsBtn) return;
		var next = !!open;
		// A keyboard-initiated open must not animate: the user is already mid-action.
		if (next && opts && opts.instant) settingsPanel.setAttribute("data-instant", "");
		if (next) settingsPanel.removeAttribute("hidden");
		else {
			settingsPanel.setAttribute("hidden", "");
			// Cleared on close so the next pointer open still animates.
			settingsPanel.removeAttribute("data-instant");
		}
		settingsBtn.setAttribute("aria-expanded", next ? "true" : "false");
		if (settingsWrap) settingsWrap.setAttribute("data-open", next ? "1" : "0");
		if (!next && opts && opts.restore) settingsBtn.focus();
	}

	if (settingsBtn && settingsPanel) {
		settingsBtn.addEventListener("click", function (e) {
			var open = settingsPanel.hasAttribute("hidden");
			setSettingsOpen(open, { instant: e.detail === 0 });
			// Keyboard activation (detail 0) hands focus to the first control; a pointer
			// click leaves focus on the gear so the panel does not steal it.
			if (open && e.detail === 0) {
				var first = settingsPanel.querySelector("button:not([disabled])");
				if (first) first.focus();
			}
		});
		if (settingsClose) settingsClose.addEventListener("click", function () { setSettingsOpen(false, { restore: true }); });
		// Presses inside the panel (including on a control) must not dismiss it.
		document.addEventListener("pointerdown", function (e) {
			if (settingsPanel.hasAttribute("hidden")) return;
			if (settingsWrap && settingsWrap.contains(e.target)) return;
			setSettingsOpen(false);
		});
		// The full-reply modal and the ask panel own Escape while they are up.
		document.addEventListener("keydown", function (e) {
			if (e.key !== "Escape" || settingsPanel.hasAttribute("hidden")) return;
			if (document.querySelector(".qa-modal.show, .media-modal.show")) return;
			var askPanelEl = document.getElementById("askPanel");
			if (askPanelEl && !askPanelEl.hasAttribute("hidden")) return;
			e.preventDefault();
			setSettingsOpen(false, { restore: true });
		});
	}

	/* ---------- toast ---------- */

	var toastEl = document.getElementById("toast");
	var toastTimer = null;
	function toast(msg, ms) {
		toastEl.textContent = msg;
		toastEl.classList.add("show");
		if (toastTimer) clearTimeout(toastTimer);
		toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, typeof ms === "number" && ms > 0 ? ms : 1800);
	}

	// One polite live region for state changes that have no visible counterpart. Clearing
	// first makes a repeated message announce again.
	var srLive = document.getElementById("srLive");
	function announce(msg) {
		if (!srLive || !msg) return;
		srLive.textContent = "";
		setTimeout(function () { srLive.textContent = msg; }, 30);
	}

	/* Revision-complete chip: its own element (the export drops it) so a batch result
	   never collides with the transient queue toasts. */
	var revToastEl = document.getElementById("revToast");
	var revToastTimer = null;
	var REV_TOAST_MS = 3500;
	function showRevToast(msg) {
		if (!revToastEl || !msg) return;
		revToastEl.hidden = false;
		revToastEl.textContent = msg;
		revToastEl.classList.add("show");
		if (revToastTimer) clearTimeout(revToastTimer);
		revToastTimer = setTimeout(function () {
			revToastEl.classList.remove("show");
			revToastTimer = setTimeout(function () { revToastEl.hidden = true; revToastEl.textContent = ""; }, 260);
		}, REV_TOAST_MS);
	}

	/* ---------- table of contents ---------- */

	var tocAside = document.getElementById("toc");
	var tocNav = document.getElementById("tocNav");
	function buildToc(toc) {
		tocNav.innerHTML = "";
		if (!toc || toc.length < 2) { tocAside.classList.add("hidden"); return; }
		tocAside.classList.remove("hidden");
		for (var i = 0; i < toc.length; i++) {
			var item = toc[i];
			var a = document.createElement("a");
			a.className = "toc-link level-" + item.level;
			a.href = "#" + item.id;
			a.textContent = item.text;
			a.setAttribute("data-target", item.id);
			tocNav.appendChild(a);
		}
	}
	tocNav.addEventListener("click", function (e) {
		var a = e.target.closest ? e.target.closest(".toc-link") : null;
		if (!a) return;
		e.preventDefault();
		var el = document.getElementById(a.getAttribute("data-target"));
		if (el) {
			el.scrollIntoView({ behavior: motionOK() ? "smooth" : "auto", block: "start" });
			if (history.replaceState) history.replaceState(null, "", "#" + encodeURIComponent(a.getAttribute("data-target")));
		}
	});

	/* ---------- scroll: progress, spy, chrome ---------- */

	var progressBar = document.getElementById("progressBar");
	var topbar = document.getElementById("topbar");
	var toTop = document.getElementById("toTop");
	var ticking = false;
	function onScroll() {
		if (ticking) return;
		ticking = true;
		requestAnimationFrame(function () {
			ticking = false;
			var doc = document.documentElement;
			var max = doc.scrollHeight - doc.clientHeight;
			progressBar.style.transform = "scaleX(" + (max > 0 ? doc.scrollTop / max : 0) + ")";
			topbar.classList.toggle("scrolled", doc.scrollTop > 8);
			toTop.classList.toggle("show", doc.scrollTop > 600);

			var links = tocNav.querySelectorAll(".toc-link");
			if (links.length) {
				var active = links[0];
				for (var i = 0; i < links.length; i++) {
					var target = document.getElementById(links[i].getAttribute("data-target"));
					if (target && target.getBoundingClientRect().top <= 110) active = links[i];
				}
				for (var j = 0; j < links.length; j++) links[j].classList.toggle("active", links[j] === active);
			}
		});
	}
	window.addEventListener("scroll", onScroll, { passive: true });
	window.addEventListener("resize", onScroll);
	toTop.addEventListener("click", function () {
		window.scrollTo({ top: 0, behavior: motionOK() ? "smooth" : "auto" });
	});

	/* ---------- syntax highlighting (conservative tokenizer) ---------- */

	var KW = {
		clike: ("abstract as async await break case catch class const continue debugger default delete do else enum " +
			"export extends false final finally for from function get if implements import in instanceof interface let " +
			"new null of override package private protected public return set static super switch this throw true try " +
			"type typeof undefined var void while with yield struct impl trait pub use mod match loop where fun val " +
			"declare namespace").split(" "),
		hash: ("and as assert async await break class continue def del elif else except false finally for from global if " +
			"import in is lambda none nonlocal not or pass raise return true try while with yield require then fi done " +
			"function local export alias esac elif").split(" "),
		sql: ("select from where insert into values update delete set join left right inner outer on group by order having " +
			"limit offset as distinct union all create table alter drop primary key foreign references index view with " +
			"case when then else end and or not null asc desc").split(" "),
		json: "true false null".split(" "),
	};

	function kwSet(words) {
		var s = Object.create(null);
		for (var i = 0; i < words.length; i++) s[words[i]] = 1;
		return s;
	}
	KW.clike = kwSet(KW.clike);
	KW.hash = kwSet(KW.hash);
	KW.sql = kwSet(KW.sql);
	KW.json = kwSet(KW.json);

	var RE_IDENT = /[A-Za-z_$][A-Za-z0-9_$]*/y;
	var RE_NUM = /0[xXbBoO][0-9a-fA-F_]+|(?:\\d[\\d_]*(?:\\.\\d[\\d_]*)?(?:[eE][+-]?\\d+)?)|#[0-9a-fA-F]{3,8}\\b/y;
	var RE_LINE_COMMENT = /\\/\\/[^\\n]*/y;
	var RE_HASH_COMMENT = /#[^\\n]*/y;
	var RE_SQL_COMMENT = /--[^\\n]*/y;
	var RE_BLOCK_COMMENT = /\\/\\*[\\s\\S]*?(?:\\*\\/|$)/y;
	var RE_XML_COMMENT = /<!--[\\s\\S]*?(?:-->|$)/y;
	var RE_STR_D = /"(?:\\\\.|[^"\\\\\\n])*(?:"|$)/y;
	var RE_STR_S = /'(?:\\\\.|[^'\\\\\\n])*(?:'|$)/y;
	var RE_STR_T = /\\x60(?:\\\\.|[^\\x60\\\\])*?(?:\\x60|$)/y;
	var RE_TAG = /<\\/?[A-Za-z][A-Za-z0-9:_-]*/y;

	function rulesFor(lang) {
		var l = (lang || "").toLowerCase();
		var strings = [
			{ cls: "s", re: RE_STR_D }, { cls: "s", re: RE_STR_S }, { cls: "s", re: RE_STR_T },
		];
		var nums = [{ cls: "n", re: RE_NUM }];
		if (["js", "mjs", "cjs", "javascript", "jsx", "ts", "typescript", "tsx", "java", "c", "cpp", "cc", "h", "hpp",
			"cs", "c#", "go", "golang", "rs", "rust", "swift", "kt", "kotlin", "scala", "dart", "groovy"].indexOf(l) >= 0) {
			return [{ cls: "c", re: RE_LINE_COMMENT }, { cls: "c", re: RE_BLOCK_COMMENT }].concat(strings, [
				{ cls: "ident", re: RE_IDENT, kw: KW.clike }, { cls: "y", re: RE_TAG },
			], nums);
		}
		if (["py", "python", "rb", "ruby", "sh", "bash", "zsh", "shell", "console", "yaml", "yml", "toml", "ini",
			"make", "makefile", "dockerfile", "perl", "r", "lua", "ps1", "powershell"].indexOf(l) >= 0) {
			return [{ cls: "c", re: RE_HASH_COMMENT }].concat(strings, [
				{ cls: "ident", re: RE_IDENT, kw: KW.hash },
			], nums);
		}
		if (["sql", "pgsql", "mysql", "sqlite", "postgres"].indexOf(l) >= 0) {
			return [{ cls: "c", re: RE_SQL_COMMENT }, { cls: "c", re: RE_BLOCK_COMMENT }].concat(strings, [
				{ cls: "ident", re: RE_IDENT, kw: KW.sql },
			], nums);
		}
		if (["json", "jsonc"].indexOf(l) >= 0) {
			return [{ cls: "s", re: RE_STR_D }, { cls: "ident", re: RE_IDENT, kw: KW.json }].concat(nums);
		}
		if (["css", "scss", "less", "styl"].indexOf(l) >= 0) {
			return [{ cls: "c", re: RE_BLOCK_COMMENT }].concat(strings, nums);
		}
		if (["html", "xml", "svg", "vue", "svelte", "markdown", "md"].indexOf(l) >= 0) {
			return [{ cls: "c", re: RE_XML_COMMENT }, { cls: "y", re: RE_TAG }].concat(strings, nums);
		}
		return [{ cls: "c", re: RE_LINE_COMMENT }, { cls: "c", re: RE_BLOCK_COMMENT }].concat(strings, nums);
	}

	function escText(s) {
		return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
	}

	function highlight(code, lang) {
		var rules = rulesFor(lang);
		var out = "";
		var pos = 0;
		var len = code.length;
		while (pos < len) {
			var hitCls = null, hitText = null, hitKw = null;
			for (var i = 0; i < rules.length; i++) {
				var re = rules[i].re;
				re.lastIndex = pos;
				var m = re.exec(code);
				if (m && m[0]) {
					hitCls = rules[i].cls;
					hitText = m[0];
					hitKw = rules[i].kw || null;
					break;
				}
			}
			if (hitText) {
				if (hitCls === "ident") {
					var next = code.charAt(pos + hitText.length);
					var cls = null;
					if (hitKw && hitKw[hitText.toLowerCase()]) cls = "tok-k";
					else if (next === "(") cls = "tok-f";
					else if (/^[A-Z]/.test(hitText)) cls = "tok-t";
					out += cls ? '<span class="' + cls + '">' + escText(hitText) + "</span>" : escText(hitText);
				} else {
					out += '<span class="tok-' + hitCls + '">' + escText(hitText) + "</span>";
				}
				pos += hitText.length;
			} else {
				out += escText(code.charAt(pos));
				pos += 1;
			}
		}
		return out;
	}

	/* ---------- code enhancements ---------- */

	function enhanceCode(scope) {
		var blocks = (scope || document).querySelectorAll(".code-block");
		for (var i = 0; i < blocks.length; i++) {
			var block = blocks[i];
			var head = block.querySelector(":scope > .code-head");
			if (head && !head.querySelector(".copy-btn")) {
				var btn = document.createElement("button");
				btn.type = "button";
				btn.className = "copy-btn";
				btn.textContent = T.copyBtn;
				btn.addEventListener("click", onCopy);
				head.appendChild(btn);
			}
			var code = block.querySelector(":scope > pre > code");
			if (code && !code.getAttribute("data-hl")) {
				code.setAttribute("data-hl", "1");
				code.innerHTML = highlight(code.textContent, (block.getAttribute("data-lang") || "").replace(/^language-/, ""));
			}
		}
		var bare = (scope || document).querySelectorAll("pre:not(.code-block pre)");
		for (var j = 0; j < bare.length; j++) {
			var pre = bare[j];
			if (pre.closest && pre.closest(".code-block")) continue;
			// Keep mermaid blocks as bare pre (pre.mermaid and .mermaid children); renderMermaidBlocks owns them, so skip the code-block wrapper.
			if (pre.classList.contains("mermaid") || (pre.closest && pre.closest(".mermaid"))) continue;
			var wrap = document.createElement("div");
			wrap.className = "code-block";
			wrap.setAttribute("data-lang", "text");
			var h = document.createElement("div");
			h.className = "code-head";
			h.innerHTML = '<span class="code-lang">text</span>';
			pre.parentNode.insertBefore(wrap, pre);
			wrap.appendChild(h);
			wrap.appendChild(pre);
		}
	}

	function onCopy(e) {
		var btn = e.currentTarget;
		var block = btn.closest(".code-block");
		var pre = block ? block.querySelector("pre") : null;
		if (!pre) return;
		var text = pre.innerText;
		var done = function () {
			btn.textContent = T.copyDone;
			btn.classList.add("done");
			toast(T.copyToast);
			setTimeout(function () { btn.textContent = T.copyBtn; btn.classList.remove("done"); }, 1600);
		};
		if (navigator.clipboard && navigator.clipboard.writeText) {
			navigator.clipboard.writeText(text).then(done, function () { toast(T.copyFailToast); });
		} else {
			var ta = document.createElement("textarea");
			ta.value = text;
			document.body.appendChild(ta);
			ta.select();
			try { document.execCommand("copy"); done(); } catch (err) { toast(T.copyFailToast); }
			document.body.removeChild(ta);
		}
	}

	/* ---------- mermaid diagrams (lazy-load the injected same-origin runtime, fully offline) ---------- */

	// The server-injected URL carries ?token=; the bare path is the standalone
	// fallback used when the server does not pass mermaidUrl at all.
	var mermaidUrl = DOC.mermaidUrl || "/mermaid.mjs";

	var mermaidPromise = null;
	var mermaidSeq = 0;      // mermaid.render requires a unique id on every call
	var mermaidTheme = "";   // theme already passed to initialize(); re-initialize before rendering after a switch

	// Called only when the document contains pre.mermaid; a failed load clears the cache so the next call retries.
	function loadMermaid() {
		if (!mermaidPromise) {
			mermaidPromise = import(mermaidUrl).catch(function (e) {
				mermaidPromise = null;
				throw e;
			});
		}
		return mermaidPromise;
	}

	// Render one block: on success an adjacent div.mermaid-rendered carries the svg and
	// the pre is hidden as a source backup; on failure the escaped source stays visible.
	// Never throws outwards.
	function renderMermaidOne(mermaid, pre, animate) {
		try {
			var id = "mmd-" + (++mermaidSeq);
			mermaid.render(id, pre.textContent).then(function (r) {
				var svg = r && r.svg ? r.svg : "";
				// The pre may have been replaced by an SSE update; do not insert into the DOM then.
				if (!svg || !pre.parentNode) throw new Error("mermaid empty svg");
				var box = document.createElement("div");
				box.className = animate ? "mermaid-rendered mermaid-enter" : "mermaid-rendered";
				box.innerHTML = svg;
				box.appendChild(buildMediaActions());
				pre.parentNode.insertBefore(box, pre.nextSibling);
				pre.style.display = "none";
				pre.setAttribute("data-mmd", "done");
				pre.setAttribute("data-status", "done");
			}).catch(function (e) {
				try {
					pre.style.display = "";
					pre.setAttribute("data-status", "error");
				} catch (err) { /* the node may have been replaced; ignore */ }
				console.warn("[md-preview] mermaid render failed:", e);
			});
		} catch (e) {
			try { pre.setAttribute("data-status", "error"); } catch (err) { /* ignore */ }
			console.warn("[md-preview] mermaid render failed:", e);
		}
	}

	// Render pre.mermaid nodes inside scope that are still unprocessed (no data-mmd marker).
	function renderMermaidBlocks(scope, animate) {
		var list = [];
		try {
			var nodes = (scope || document).querySelectorAll("pre.mermaid");
			for (var i = 0; i < nodes.length; i++) {
				if (nodes[i].getAttribute("data-mmd")) continue;
				nodes[i].setAttribute("data-mmd", "pending");   // guard against duplicate rendering from concurrent calls
				nodes[i].setAttribute("data-status", "loading");
				list.push(nodes[i]);
			}
		} catch (e) {
			console.warn("[md-preview] mermaid scan failed:", e);
			return;
		}
		if (!list.length) return;
		loadMermaid().then(function (mod) {
			var mermaid = (mod && mod.default) || mod;
			// initialize the theme once; re-initialize before rendering after a theme switch
			var theme = root.dataset.theme === "dark" ? "dark" : "default";
			if (mermaidTheme !== theme) {
				mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: theme });
				mermaidTheme = theme;
			}
			for (var i = 0; i < list.length; i++) renderMermaidOne(mermaid, list[i], animate);
		}).catch(function (e) {
			// mermaid failed to load/initialize: fall back to source view for every block
			for (var i = 0; i < list.length; i++) {
				try {
					list[i].style.display = "";
					list[i].setAttribute("data-status", "error");
				} catch (err) { /* ignore */ }
			}
			console.warn("[md-preview] mermaid load failed:", e);
		});
	}

	// Re-render after a theme switch: drop old div.mermaid-rendered nodes, show the pre again, render for the new theme.
	function rerenderMermaidForTheme() {
		try {
			var done = document.querySelectorAll('pre.mermaid[data-mmd="done"]');
			if (!done.length) return;
			for (var i = 0; i < done.length; i++) {
				var pre = done[i];
				var box = pre.nextElementSibling;
				if (box && box.classList.contains("mermaid-rendered") && box.parentNode) {
					box.parentNode.removeChild(box);
				}
				pre.style.display = "";
				pre.removeAttribute("data-mmd");
				pre.removeAttribute("data-status");
			}
			renderMermaidBlocks(document, false);
		} catch (e) {
			console.warn("[md-preview] mermaid theme re-render failed:", e);
		}
	}

	/* ---------- media zoom & individual download (images + rendered mermaid) ---------- */

	var MEDIA_ICON_ZOOM = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
	var MEDIA_ICON_DL = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M6.5 10.5 12 16l5.5-5.5"/><path d="M4.5 19.5h15"/></svg>';
	var mediaModal = document.getElementById("mediaModal");
	var mediaModalTitle = document.getElementById("mediaModalTitle");
	var mediaModalStage = document.getElementById("mediaModalStage");
	var mediaModalCanvas = document.getElementById("mediaModalCanvas");
	var mediaZoomOut = document.getElementById("mediaZoomOut");
	var mediaZoomReset = document.getElementById("mediaZoomReset");
	var mediaZoomIn = document.getElementById("mediaZoomIn");
	var mediaDlPrimary = document.getElementById("mediaDlPrimary");
	var mediaDlPng = document.getElementById("mediaDlPng");
	var mediaModalClose = document.getElementById("mediaModalClose");
	var mediaState = null;
	var mediaDragged = false;

	function buildMediaActions() {
		var bar = document.createElement("div");
		bar.className = "media-actions";
		var zoomBtn = document.createElement("button");
		zoomBtn.type = "button";
		zoomBtn.className = "media-action-btn";
		zoomBtn.setAttribute("data-media-act", "zoom");
		zoomBtn.setAttribute("data-i18n-title", "mediaZoom");
		zoomBtn.setAttribute("data-i18n-aria", "mediaZoom");
		zoomBtn.title = T.mediaZoom || "Enlarge";
		zoomBtn.setAttribute("aria-label", T.mediaZoom || "Enlarge");
		zoomBtn.innerHTML = MEDIA_ICON_ZOOM;
		var dlBtn = document.createElement("button");
		dlBtn.type = "button";
		dlBtn.className = "media-action-btn";
		dlBtn.setAttribute("data-media-act", "download");
		dlBtn.setAttribute("data-i18n-title", "mediaDownload");
		dlBtn.setAttribute("data-i18n-aria", "mediaDownload");
		dlBtn.title = T.mediaDownload || "Download";
		dlBtn.setAttribute("aria-label", T.mediaDownload || "Download");
		dlBtn.innerHTML = MEDIA_ICON_DL;
		bar.appendChild(zoomBtn);
		bar.appendChild(dlBtn);
		return bar;
	}

	function wrapMediaImage(img) {
		if (!img || !img.parentNode) return;
		if (img.closest && (img.closest(".media-img-wrap") || img.closest("a") || img.closest("#mediaModal"))) return;
		if (!img.complete || img.naturalWidth < 80 || img.naturalHeight < 48) return;
		var wrap = document.createElement("span");
		wrap.className = "media-img-wrap";
		img.parentNode.insertBefore(wrap, img);
		wrap.appendChild(img);
		wrap.appendChild(buildMediaActions());
	}

	function enhanceMedia(scope) {
		var rootEl = scope || document;
		var diagrams = rootEl.querySelectorAll(".mermaid-rendered");
		for (var i = 0; i < diagrams.length; i++) {
			if (!diagrams[i].querySelector(".media-actions") && diagrams[i].querySelector("svg")) {
				diagrams[i].appendChild(buildMediaActions());
			}
		}
		var imgs = rootEl.querySelectorAll(".content img, .chat-body img, .qa-modal-body img");
		for (var j = 0; j < imgs.length; j++) {
			var img = imgs[j];
			if (img.closest && (img.closest(".media-img-wrap") || img.closest("a") || img.closest("#mediaModal"))) continue;
			if (img.complete && img.naturalWidth > 0) {
				wrapMediaImage(img);
			} else if (!img.getAttribute("data-media-bound")) {
				img.setAttribute("data-media-bound", "1");
				(function (target) {
					target.addEventListener("load", function () { wrapMediaImage(target); }, { once: true });
				})(img);
			}
		}
	}

	function mediaDocPrefix() {
		var sub = document.querySelector(".doc-sub");
		var name = sub ? baseName(sub.textContent || "") : "";
		name = name.replace(/\\.[^.]+$/, "").replace(/[^a-zA-Z0-9\\u4e00-\\u9fff._-]+/g, "-").replace(/^-+|-+$/g, "");
		return name || "document";
	}

	function sanitizeFileStem(raw, fallback) {
		var s = String(raw || "").trim()
			.replace(/[\\\\/:*?"<>|\\r\\n]+/g, "-")
			.replace(/\\s+/g, "-")
			.replace(/-+/g, "-")
			.replace(/^-+|-+$/g, "");
		if (s.length > 48) s = s.slice(0, 48).replace(/-+$/, "");
		return s || fallback;
	}

	function triggerBlobDownload(blob, filename) {
		var url = URL.createObjectURL(blob);
		var a = document.createElement("a");
		a.href = url;
		a.download = filename;
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
	}

	function extFromMime(mime) {
		var m = String(mime || "").toLowerCase().split(";")[0].trim();
		if (m === "image/png") return "png";
		if (m === "image/jpeg" || m === "image/jpg") return "jpg";
		if (m === "image/gif") return "gif";
		if (m === "image/webp") return "webp";
		if (m === "image/svg+xml") return "svg";
		if (m === "image/avif") return "avif";
		if (m === "image/bmp") return "bmp";
		if (m === "image/x-icon" || m === "image/vnd.microsoft.icon") return "ico";
		return "";
	}

	function mermaidFilename(boxEl, ext) {
		var all = document.querySelectorAll(".mermaid-rendered");
		var idx = 1;
		for (var i = 0; i < all.length; i++) {
			if (all[i] === boxEl) { idx = i + 1; break; }
		}
		return mediaDocPrefix() + "-mermaid-" + idx + "." + ext;
	}

	function imageFilename(imgEl, mime) {
		var src = imgEl.getAttribute("src") || "";
		var mimeExt = extFromMime(mime);
		if (src && src.slice(0, 5) !== "data:" && src.indexOf("/asset/") !== 0) {
			try {
				var u = new URL(src, location.href);
				var tail = (u.pathname.split("/").pop() || "").trim();
				if (tail && tail.indexOf(".") > 0) {
					return sanitizeFileStem(tail.replace(/\\.[^.]+$/, ""), "image") + "." + (tail.split(".").pop().toLowerCase() || mimeExt || "png");
				}
			} catch (e) { /* fall through */ }
		}
		var all = document.querySelectorAll(".content img, .qa-a img, .qa-modal-body img, .chat-body img");
		var idx = 1;
		for (var i = 0; i < all.length; i++) {
			if (all[i] === imgEl) { idx = i + 1; break; }
		}
		var stem = sanitizeFileStem(imgEl.getAttribute("alt") || imgEl.getAttribute("title"), "image-" + idx);
		return stem + "." + (mimeExt || "png");
	}

	function getSvgNaturalSize(svgEl) {
		var vb = svgEl.viewBox && svgEl.viewBox.baseVal;
		if (vb && vb.width > 0 && vb.height > 0) {
			return { x: vb.x, y: vb.y, w: vb.width, h: vb.height, hasViewBox: true };
		}
		var w = parseFloat(svgEl.getAttribute("width") || "");
		var h = parseFloat(svgEl.getAttribute("height") || "");
		if (isFinite(w) && w > 0 && isFinite(h) && h > 0) {
			return { x: 0, y: 0, w: w, h: h, hasViewBox: false };
		}
		var rect = svgEl.getBoundingClientRect();
		return { x: 0, y: 0, w: Math.max(1, rect.width || 400), h: Math.max(1, rect.height || 300), hasViewBox: false };
	}

	function resolveMermaidBg(boxEl) {
		var bg = boxEl ? getComputedStyle(boxEl).backgroundColor : "";
		if (!bg || bg === "transparent" || bg === "rgba(0, 0, 0, 0)") {
			bg = root.dataset.theme === "dark" ? "#161a22" : "#f6f8fa";
		}
		return bg;
	}

	function prepareMermaidSvg(svgEl, boxEl) {
		if (!svgEl) return null;
		var size = getSvgNaturalSize(svgEl);
		var clone = svgEl.cloneNode(true);
		clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
		clone.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
		if (!size.hasViewBox) clone.setAttribute("viewBox", "0 0 " + size.w + " " + size.h);
		var w = Math.max(1, Math.ceil(size.w));
		var h = Math.max(1, Math.ceil(size.h));
		clone.setAttribute("width", String(w));
		clone.setAttribute("height", String(h));
		clone.style.maxWidth = "none";
		clone.style.width = w + "px";
		clone.style.height = h + "px";
		var bg = resolveMermaidBg(boxEl);
		var rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
		rect.setAttribute("x", String(size.x));
		rect.setAttribute("y", String(size.y));
		rect.setAttribute("width", String(size.w));
		rect.setAttribute("height", String(size.h));
		rect.setAttribute("fill", bg);
		clone.insertBefore(rect, clone.firstChild);
		var xml = '<?xml version="1.0" encoding="UTF-8"?>\\n' + new XMLSerializer().serializeToString(clone);
		return { xml: xml, w: w, h: h, bg: bg };
	}

	function downloadMermaidSvg(svgEl, boxEl, fallback) {
		var info = prepareMermaidSvg(svgEl, boxEl);
		if (!info) { toast(T.mediaDownloadFailToast); return; }
		var name = mermaidFilename(boxEl, "svg");
		triggerBlobDownload(new Blob([info.xml], { type: "image/svg+xml;charset=utf-8" }), name);
		toast(fallback ? T.mediaPngFallbackToast : T.mediaSavedToast.replace("{name}", name));
	}

	function downloadMermaidPng(svgEl, boxEl) {
		var info = prepareMermaidSvg(svgEl, boxEl);
		if (!info) { toast(T.mediaDownloadFailToast); return; }
		var name = mermaidFilename(boxEl, "png");
		var dataUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(info.xml);
		var img = new Image();
		img.onload = function () {
			try {
				var scaleFactor = Math.min(2, Math.max(1, Math.floor(4096 / Math.max(info.w, info.h, 1))));
				var canvas = document.createElement("canvas");
				canvas.width = Math.max(1, Math.round(info.w * scaleFactor));
				canvas.height = Math.max(1, Math.round(info.h * scaleFactor));
				var ctx = canvas.getContext("2d");
				if (!ctx) throw new Error("no 2d context");
				ctx.fillStyle = info.bg;
				ctx.fillRect(0, 0, canvas.width, canvas.height);
				ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
				canvas.toBlob(function (blob) {
					if (!blob) { downloadMermaidSvg(svgEl, boxEl, true); return; }
					triggerBlobDownload(blob, name);
					toast(T.mediaSavedToast.replace("{name}", name));
				}, "image/png");
			} catch (err) {
				downloadMermaidSvg(svgEl, boxEl, true);
			}
		};
		img.onerror = function () { downloadMermaidSvg(svgEl, boxEl, true); };
		img.src = dataUrl;
	}

	function downloadMediaImage(imgEl) {
		if (!imgEl) return;
		var src = imgEl.currentSrc || imgEl.getAttribute("src") || "";
		if (!src) { toast(T.mediaDownloadFailToast); return; }
		fetch(src, { credentials: "same-origin" }).then(function (res) {
			if (markAuthFromResponse(res)) throw new Error("auth");
			if (!res.ok) throw new Error("http " + res.status);
			return res.blob();
		}).then(function (blob) {
			var name = imageFilename(imgEl, blob.type || "");
			triggerBlobDownload(blob, name);
			toast(T.mediaSavedToast.replace("{name}", name));
		}).catch(function () {
			if (src.slice(0, 5) === "http:" || src.slice(0, 6) === "https:") {
				window.open(src, "_blank", "noopener,noreferrer");
				toast(T.mediaCorsOpenToast);
			} else {
				toast(T.mediaDownloadFailToast);
			}
		});
	}

	function applyMediaZoom(nextScale) {
		if (!mediaState || !mediaState.el || !mediaModalStage) return;
		mediaState.scale = Math.min(5, Math.max(0.25, nextScale));
		mediaState.el.style.width = Math.max(1, Math.round(mediaState.w * mediaState.scale)) + "px";
		mediaState.el.style.height = Math.max(1, Math.round(mediaState.h * mediaState.scale)) + "px";
		if (mediaZoomReset) mediaZoomReset.textContent = Math.round(mediaState.scale * 100) + "%";
		var pannable = mediaModalStage.scrollWidth > mediaModalStage.clientWidth + 2 || mediaModalStage.scrollHeight > mediaModalStage.clientHeight + 2;
		mediaModalStage.classList.toggle("is-pannable", pannable);
	}

	function openMediaModal(kind, sourceEl, boxEl) {
		if (!mediaModal || !mediaModalCanvas || !mediaModalStage || !sourceEl) return;
		mediaModalCanvas.innerHTML = "";
		var el, baseW, baseH, title;
		if (kind === "mermaid") {
			var size = getSvgNaturalSize(sourceEl);
			baseW = size.w;
			baseH = size.h;
			el = sourceEl.cloneNode(true);
			if (!size.hasViewBox) el.setAttribute("viewBox", "0 0 " + baseW + " " + baseH);
			el.removeAttribute("width");
			el.removeAttribute("height");
			el.style.maxWidth = "none";
			title = T.mediaMermaidTitle || "Mermaid diagram";
		} else {
			if (!sourceEl.complete || sourceEl.naturalWidth <= 0) return;
			baseW = sourceEl.naturalWidth;
			baseH = sourceEl.naturalHeight;
			el = document.createElement("img");
			el.src = sourceEl.currentSrc || sourceEl.getAttribute("src") || "";
			el.alt = sourceEl.getAttribute("alt") || "";
			title = sourceEl.getAttribute("alt") || sourceEl.getAttribute("title") || T.mediaImageTitle || "Image";
		}
		mediaModal.setAttribute("data-media-kind", kind);
		if (mediaModalTitle) mediaModalTitle.textContent = title;
		if (mediaDlPrimary) {
			var lbl = mediaDlPrimary.querySelector("span");
			var key = kind === "mermaid" ? "mediaDownloadSvg" : "mediaDownload";
			if (lbl) { lbl.setAttribute("data-i18n", key); lbl.textContent = T[key] || ""; }
		}
		if (mediaDlPng) mediaDlPng.hidden = kind !== "mermaid";
		mediaModalCanvas.appendChild(el);
		mediaModal.classList.add("show");
		document.body.style.overflow = "hidden";
		var availW = Math.max(200, mediaModalStage.clientWidth - 48);
		var availH = Math.max(200, mediaModalStage.clientHeight - 48);
		var maxAuto = kind === "mermaid" ? 2.5 : 1.5;
		var fitScale = Math.max(0.25, Math.min(availW / baseW, availH / baseH, maxAuto));
		mediaState = { kind: kind, sourceEl: sourceEl, boxEl: boxEl || null, el: el, w: baseW, h: baseH, scale: fitScale, fitScale: fitScale };
		applyMediaZoom(fitScale);
		mediaModalStage.scrollTop = 0;
		mediaModalStage.scrollLeft = 0;
	}

	function closeMediaModal() {
		if (!mediaModal) return;
		mediaModal.classList.remove("show");
		mediaModal.removeAttribute("data-media-kind");
		if (mediaModalCanvas) mediaModalCanvas.innerHTML = "";
		if (mediaModalStage) mediaModalStage.classList.remove("is-pannable", "is-panning");
		mediaState = null;
		if (!(qaModal && qaModal.classList.contains("show"))) {
			document.body.style.overflow = "";
		}
	}

	if (mediaModal) {
		mediaModal.addEventListener("click", function (e) {
			if (mediaDragged) { mediaDragged = false; return; }
			if (e.target === mediaModal) closeMediaModal();
		});
		if (mediaModalClose) mediaModalClose.addEventListener("click", closeMediaModal);
		if (mediaZoomOut) mediaZoomOut.addEventListener("click", function () { if (mediaState) applyMediaZoom(mediaState.scale / 1.25); });
		if (mediaZoomIn) mediaZoomIn.addEventListener("click", function () { if (mediaState) applyMediaZoom(mediaState.scale * 1.25); });
		if (mediaZoomReset) mediaZoomReset.addEventListener("click", function () { if (mediaState) applyMediaZoom(mediaState.fitScale); });
		if (mediaDlPrimary) mediaDlPrimary.addEventListener("click", function () {
			if (!mediaState) return;
			if (mediaState.kind === "mermaid") downloadMermaidSvg(mediaState.sourceEl, mediaState.boxEl, false);
			else downloadMediaImage(mediaState.sourceEl);
		});
		if (mediaDlPng) mediaDlPng.addEventListener("click", function () {
			if (!mediaState || mediaState.kind !== "mermaid") return;
			downloadMermaidPng(mediaState.sourceEl, mediaState.boxEl);
		});
		if (mediaModalCanvas) mediaModalCanvas.addEventListener("dblclick", function () {
			if (!mediaState) return;
			var zoomed = Math.abs(mediaState.scale - mediaState.fitScale) > 0.05;
			applyMediaZoom(zoomed ? mediaState.fitScale : Math.min(4, Math.max(mediaState.fitScale * 1.8, 1)));
		});
		if (mediaModalStage) {
			mediaModalStage.addEventListener("wheel", function (e) {
				if (!mediaState || !(e.ctrlKey || e.metaKey)) return;
				e.preventDefault();
				applyMediaZoom(mediaState.scale * (e.deltaY < 0 ? 1.12 : 1 / 1.12));
			}, { passive: false });
			var panOrigin = null;
			mediaModalStage.addEventListener("mousedown", function (e) {
				if (e.button !== 0 || !mediaModalStage.classList.contains("is-pannable")) return;
				mediaDragged = false;
				panOrigin = { x: e.clientX, y: e.clientY, left: mediaModalStage.scrollLeft, top: mediaModalStage.scrollTop };
				mediaModalStage.classList.add("is-panning");
				e.preventDefault();
			});
			window.addEventListener("mousemove", function (e) {
				if (!panOrigin) return;
				var dx = e.clientX - panOrigin.x;
				var dy = e.clientY - panOrigin.y;
				if (Math.abs(dx) > 4 || Math.abs(dy) > 4) mediaDragged = true;
				mediaModalStage.scrollLeft = panOrigin.left - dx;
				mediaModalStage.scrollTop = panOrigin.top - dy;
			});
			window.addEventListener("mouseup", function () {
				if (!panOrigin) return;
				panOrigin = null;
				mediaModalStage.classList.remove("is-panning");
				setTimeout(function () { mediaDragged = false; }, 0);
			});
		}
		document.addEventListener("keydown", function (e) {
			if (!mediaModal.classList.contains("show")) return;
			if (e.key === "Escape") {
				e.preventDefault();
				e.stopImmediatePropagation();
				closeMediaModal();
				return;
			}
			if (e.key === "+" || e.key === "=") { e.preventDefault(); if (mediaState) applyMediaZoom(mediaState.scale * 1.25); }
			else if (e.key === "-" || e.key === "_") { e.preventDefault(); if (mediaState) applyMediaZoom(mediaState.scale / 1.25); }
			else if (e.key === "0") { e.preventDefault(); if (mediaState) applyMediaZoom(mediaState.fitScale); }
		});
	}

	document.addEventListener("click", function (e) {
		var t = e.target;
		if (!t || !t.closest) return;
		var actBtn = t.closest(".media-action-btn");
		if (actBtn) {
			e.preventDefault();
			e.stopPropagation();
			var act = actBtn.getAttribute("data-media-act");
			var mmdBox = actBtn.closest(".mermaid-rendered");
			if (mmdBox) {
				var svg = mmdBox.querySelector("svg");
				if (!svg) return;
				if (act === "download") downloadMermaidSvg(svg, mmdBox, false);
				else if (act === "zoom") openMediaModal("mermaid", svg, mmdBox);
				return;
			}
			var imgWrap = actBtn.closest(".media-img-wrap");
			var wrappedImg = imgWrap ? imgWrap.querySelector("img") : null;
			if (wrappedImg) {
				if (act === "download") downloadMediaImage(wrappedImg);
				else if (act === "zoom") openMediaModal("image", wrappedImg, null);
			}
			return;
		}
		if (t.closest("#mediaModal")) return;
		var sel = window.getSelection ? window.getSelection() : null;
		if (sel && !sel.isCollapsed && String(sel.toString()).trim()) return;
		var mmd = t.closest(".mermaid-rendered");
		if (mmd) {
			var mmdSvg = mmd.querySelector("svg");
			if (mmdSvg) openMediaModal("mermaid", mmdSvg, mmd);
			return;
		}
		if (t.tagName === "IMG" && t.closest(".content, .qa-a, .qa-modal-body, .chat-body") && !t.closest("a[href]")) {
			openMediaModal("image", t, null);
		}
	});

	/* ---------- live updates ---------- */

	var livePill = document.getElementById("livePill");
	function setLive(state) {
		liveState = state;
		if (state === "live") {
			livePill.classList.remove("down");
			livePill.title = T.liveSyncTitle;
			livePill.querySelector(".live-text").textContent = T.liveSyncText;
		} else if (state === "auth") {
			// Token rejected: the pill keeps the reason visible after the toast fades.
			livePill.classList.add("down");
			livePill.title = tx("authFailLiveTitle");
			livePill.querySelector(".live-text").textContent = tx("authFailLiveText");
		} else {
			livePill.classList.add("down");
			livePill.title = T.liveDownTitle;
			livePill.querySelector(".live-text").textContent = T.liveDownText;
		}
	}

	/* ---------- workspace badge (session cwd) ---------- */

	// Show the last path segment only; the full path stays in title/aria-label.
	function applyCwd(p) {
		var chip = document.getElementById("docCwd");
		if (!chip || typeof p !== "string" || !p) return;
		var nameEl = chip.querySelector(".doc-cwd-name");
		if (nameEl) nameEl.textContent = baseName(p) || p;
		chip.setAttribute("data-cwd", p);
		chip.title = p;
		chip.setAttribute("aria-label", (T.cwdBadge || "Workspace") + ": " + p);
		chip.hidden = false;
	}

	// The composed aria-label follows the active language after an in-page switch.
	function refreshCwdAria() {
		var chip = document.getElementById("docCwd");
		if (!chip) return;
		var p = chip.getAttribute("data-cwd");
		if (p) chip.setAttribute("aria-label", (T.cwdBadge || "Workspace") + ": " + p);
	}

	function applyUpdate(d, quiet) {
		// The server may switch the UI language; a local choice (localStorage) still wins.
		if (d.lang === "en" || d.lang === "zh") {
			DOC.lang = d.lang;
			var chosen = null;
			try { chosen = localStorage.getItem("mdp.lang"); } catch (err) {}
			if (chosen !== "en" && chosen !== "zh") applyLang(d.lang);
		}
		// The badge follows the session that re-opened the document; older servers omit the field,
		// in which case the rendered value is kept untouched.
		if (typeof d.sessionCwd === "string" && d.sessionCwd) applyCwd(d.sessionCwd);
		var content = document.getElementById("content");
		content.innerHTML = d.html;
		// New content arrives with the server-rendered (English) fallback labels of
		// content-level i18n anchors such as admonition titles; apply the active UI
		// language before the enhancements run.
		applyStaticStrings();
		if (d.title) {
			document.title = d.title + " \\u00b7 " + (T.titleSuffix || "Markdown Preview");
			document.getElementById("docTitle").textContent = d.title;
		}
		buildToc(d.toc || []);
		enhanceCode(content);
		renderMermaidBlocks(content, true);
		enhanceMedia(content);
		// A finished batch may ride along with the update: adopt it silently and let the
		// replay below relight the freshly rendered blocks. The toast belongs to the
		// revision-done listener so a replayed frame never double-announces. A payload
		// older than what is already on screen is ignored, never re-applied.
		if (d.revision && typeof d.revision === "object") {
			var rvBatch = String(d.revision.batchId == null ? "" : d.revision.batchId);
			var rvAt = Number(d.revision.at) || 0;
			var sameBatch = !!REVSTATE && String(REVSTATE.batchId) === rvBatch;
			if (!sameBatch && rvAt >= (REVSTATE ? REVSTATE.at : 0)) {
				applyRevision(d.revision.batchId, d.revision.highlights, d.revision.at);
			}
		}
		restoreQaHighlights();
		flashRevision();
		onScroll();
		if (!quiet) toast(T.docUpdatedToast);
	}

	if (DOC.updateUrl && window.EventSource) {
		var es = new EventSource(DOC.updateUrl);
		var esOpened = false;
		var esErrors = 0;
		var esAuthProbed = false;
		es.onopen = function () { esOpened = true; esErrors = 0; setLive("live"); };
		es.onerror = function () {
			esErrors++;
			// Fatal (readyState 2 / CLOSED): EventSource refuses to retry, which is how a
			// 401 or 403 from the token check surfaces. The error event has no status
			// code, so confirm with one probe request before blaming the token. Some
			// browsers keep retrying even on 4xx: probe too after a few consecutive
			// failures without a single successful open.
			if (es.readyState === 2 || (!esOpened && esErrors >= 3)) {
				clearProgressView();   // a dead stream must not freeze the wait line mid-turn
				if (!esAuthProbed) { esAuthProbed = true; probeAuth(); }
				return;
			}
			setLive("down");   // retryable: the pill says disconnected, onopen restores it
		};
		es.addEventListener("update", function (e) {
			try { applyUpdate(JSON.parse(e.data)); } catch (err) { /* ignore malformed frames */ }
		});
		es.addEventListener("revision-done", function (e) {
			var d = null;
			try { d = JSON.parse(e.data); } catch (err) { return; }
			if (!d || typeof d !== "object") return;
			// Only this document's batch matters; a batchId+at pair is processed once (a
			// reconnect replays the frame).
			if (d.docId && DOC.docId && String(d.docId) !== String(DOC.docId)) return;
			var sig = String(d.batchId == null ? "" : d.batchId) + "@" + String(Number(d.at) || 0);
			if (sig === REVLASTSIG) return;
			REVLASTSIG = sig;
			applyRevision(d.batchId, d.highlights, d.at);
			showRevToast(T.reviseDone);
		});
		es.addEventListener("init", function (e) {
			try {
				var d = JSON.parse(e.data);
				applyUpdate(d, true);
				syncChatFromQa(d.qa);
				// Late catch-up: the init frame carries the live snapshot (null = nothing in flight).
				if (d.progress !== undefined) applyProgress(d.progress);
			} catch (err) { /* ignore malformed frames */ }
		});
		es.addEventListener("closing", function () {
			setLive("down");
			toast(T.serverExitToast);
		});
		es.addEventListener("ask", function (e) {
			try {
				var qa = JSON.parse(e.data);
				// Chat entries (quote === "") go to the bottom conversation area; the qa rail path below is untouched.
				if (qa.chat) { addChat(qa, false, false); return; }
				// Echo of a batch item while this tab's POST is still in flight: render the
				// "sending" label until the POST settles.
				if (QBUSY.ask && !qaState[qa.id]) qa.pending = "send";
				// A question submitted by this tab is highlighted precisely with the still-live selection Range (supports spanning elements).
				if (pendingSubmit && qa.quote === pendingSubmit.quote && qa.question === pendingSubmit.question) {
					addQa(qa, pendingSubmit.range);
					pendingSubmit = null;
				} else {
					addQa(qa);
				}
			} catch (err) { /* ignore malformed frames */ }
		});
		es.addEventListener("answer", function (e) {
			try {
				var d = JSON.parse(e.data);
				if (chatState[d.id]) {
					chatState[d.id].answerHtml = d.answerHtml;
					chatState[d.id].answeredAt = d.answeredAt;
					refreshChat(d.id);
					toast(T.qaAnsweredToast);
					return;
				}
				var entry = qaState[d.id];
				if (!entry) {
					// The batch POST response may still be in flight: create the card now and let
					// addQa patch the quote/question when that response lands.
					addQa({ id: d.id, quote: "", question: "", answerHtml: d.answerHtml, askedAt: Date.now(), answeredAt: d.answeredAt || null, pending: false });
					toast(T.qaAnsweredToast);
					return;
				}
				entry.answerHtml = d.answerHtml;
				entry.answeredAt = d.answeredAt;
				entry.pending = false;
				refreshCard(d.id);
				toast(T.qaAnsweredToast);
			} catch (err) { /* ignore malformed frames */ }
		});
		es.addEventListener("progress", function (e) {
			try {
				var d = JSON.parse(e.data);
				if (!d || typeof d !== "object") return;
				// A frame for another document must never paint this page (multi-doc isolation).
				if (d.docId && DOC.docId && String(d.docId) !== String(DOC.docId)) return;
				applyProgress(d);
			} catch (err) { /* ignore malformed frames */ }
		});
	}

	if (DOC.closeUrl && navigator.sendBeacon) {
		window.addEventListener("pagehide", function () {
			navigator.sendBeacon(DOC.closeUrl);
		});
	}

	/* ---------- ask / revise about the selection (Q&A with the agent) ---------- */

	var askUrl = DOC.askUrl || "";
	var askBatchUrl = DOC.askBatchUrl || "";
	var reviseUrl = DOC.reviseUrl || "";
	// canAsk: the single-question endpoint or its batch variant exists.
	// canRev: revise is batch-only, so it needs reviseUrl.
	var canAsk = !!(askUrl || askBatchUrl);
	var canRev = !!reviseUrl;
	var layoutEl = document.getElementById("layout");
	var contentEl = document.getElementById("content");
	var qaRail = document.getElementById("qaRail");
	var qaState = {};
	var progState = null;   // latest progress frame of this document; null = no live progress
	var qaStackTop = 0;
	var pendingSubmit = null;

	function esc(s) {
		return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
	}
	function fmtTime(t) {
		try { return new Date(t).toLocaleString(T.locale, { hour12: false }); } catch (e) { return ""; }
	}

	// Wrap only the selected text nodes. Extracting the whole Range would also clone
	// structural elements (li/tr/td) into a mark and corrupt lists and tables.
	function highlightRange(id, range) {
		if (!range || range.collapsed || !range.startContainer) return false;
		if (!contentEl.contains(range.commonAncestorContainer)) return false;
		var walker = document.createTreeWalker(contentEl, NodeFilter.SHOW_TEXT);
		var segments = [], node;
		while ((node = walker.nextNode())) {
			if (!node.nodeValue || !range.intersectsNode(node)) continue;
			var start = node === range.startContainer ? range.startOffset : 0;
			var end = node === range.endContainer ? range.endOffset : node.nodeValue.length;
			if (start >= end || !node.nodeValue.slice(start, end).trim()) continue;
			segments.push({ node: node, start: start, end: end });
		}
		var wrapped = 0;
		for (var i = 0; i < segments.length; i++) {
			var segment = segments[i];
			try {
				var textRange = document.createRange();
				textRange.setStart(segment.node, segment.start);
				textRange.setEnd(segment.node, segment.end);
				var mark = document.createElement("mark");
				mark.className = "mdp-qa-hl";
				mark.setAttribute("data-qa", id);
				textRange.surroundContents(mark);
				wrapped++;
			} catch (err) { /* keep the remaining text segments highlightable */ }
		}
		return wrapped > 0;
	}

	// Restore cases (reload / re-render / other tabs): locate the quote in the body and wrap it.
	// A quote inside one text node is wrapped directly; anything that spans inline markup
	// falls through to the cross-node locator below.
	function highlightByText(id, quote) {
		if (!quote) return false;
		if (contentEl.querySelector('mark[data-qa="' + id + '"]')) return true;
		var walker = document.createTreeWalker(contentEl, NodeFilter.SHOW_TEXT, {
			acceptNode: function (n) {
				if (!n.nodeValue || n.nodeValue.indexOf(quote) < 0) return NodeFilter.FILTER_REJECT;
				var p = n.parentNode;
				while (p && p !== contentEl) {
					if (p.classList && p.classList.contains("mdp-qa-hl")) return NodeFilter.FILTER_REJECT;
					p = p.parentNode;
				}
				return NodeFilter.FILTER_ACCEPT;
			},
		});
		var n = walker.nextNode();
		if (!n) return highlightByLocator(id, quote);
		var idx = n.nodeValue.indexOf(quote);
		var mark = document.createElement("mark");
		mark.className = "mdp-qa-hl";
		mark.setAttribute("data-qa", id);
		n.splitText(idx);
		var after = n.nextSibling;
		after.splitText(quote.length);
		after.parentNode.insertBefore(mark, after);
		mark.appendChild(after);
		return true;
	}

	/* Cross-node quote locator. highlightByText only searches inside one text node, so a
	   quote that straddles <em>/<strong>/<code>/a link never restored. This index
	   concatenates the article's text nodes, collapses whitespace runs while keeping a
	   map back to the raw offsets, and rebuilds a real Range for the quote. */
	var LOC_SKIP = "script,style,noscript,template";
	var LOC_BLOCK = "p,li,td,th,blockquote,h1,h2,h3,h4,h5,h6,pre,dt,dd,figcaption,table,caption,summary";
	var LOC_MIN = 8;
	var LOC_MAX_RAW = 2000000;

	function locIndex(rootNode) {
		var idx = { nodes: [], starts: [], raw: "", norm: null };
		if (!rootNode) return idx;
		var walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT, null, false);
		var off = 0, node;
		while ((node = walker.nextNode())) {
			if (!node.nodeValue) continue;
			var p = node.parentNode;
			if (p && p.closest && p.closest(LOC_SKIP)) continue;
			idx.nodes.push(node);
			idx.starts.push(off);
			idx.raw += node.nodeValue;
			off += node.nodeValue.length;
		}
		return idx;
	}

	function locWs(ch) {
		return ch === " " || ch === "\\t" || ch === "\\n" || ch === "\\r" || ch === "\\f" || ch.charCodeAt(0) === 160;
	}

	// Collapse whitespace runs to one space, trim, and keep map[i] = raw offset of text[i].
	function locNormalize(raw) {
		var text = "", map = [], prevSpace = true;
		for (var i = 0; i < raw.length; i++) {
			var ch = raw.charAt(i);
			if (locWs(ch)) {
				if (prevSpace) continue;
				text += " ";
				map.push(i);
				prevSpace = true;
				continue;
			}
			text += ch;
			map.push(i);
			prevSpace = false;
		}
		while (text.length && text.charAt(text.length - 1) === " ") { text = text.slice(0, -1); map.pop(); }
		return { text: text, map: map };
	}

	function locText(idx) {
		if (!idx.norm) idx.norm = locNormalize(idx.raw);
		return idx.norm;
	}

	function locNeedle(quote) {
		return locNormalize(String(quote || "")).text;
	}

	// Binary search: the text node holding raw offset "at".
	function locNodeAt(idx, at) {
		var lo = 0, hi = idx.starts.length - 1, best = 0;
		while (lo <= hi) {
			var mid = (lo + hi) >> 1;
			if (idx.starts[mid] <= at) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
		}
		var node = idx.nodes[best];
		var offset = at - idx.starts[best];
		if (offset < 0) offset = 0;
		if (offset > node.nodeValue.length) offset = node.nodeValue.length;
		return { node: node, offset: offset };
	}

	function locRange(idx, quote) {
		if (!contentEl || !idx.nodes.length) return null;
		var norm = locText(idx);
		if (!norm.text) return null;
		var needle = locNeedle(quote);
		if (needle.length < LOC_MIN) return null;
		var at = norm.text.indexOf(needle), hit = at >= 0 ? needle : "";
		if (at < 0) {
			// The rendered text may differ at the edges (partial selection, later edits):
			// retry with shorter prefixes, then with the longest single line of the quote.
			var pres = [80, 48, 24];
			for (var i = 0; i < pres.length && at < 0; i++) {
				if (needle.length <= pres[i]) continue;
				var prefix = needle.slice(0, pres[i]);
				var hitAt = norm.text.indexOf(prefix);
				if (hitAt >= 0) { at = hitAt; hit = prefix; }
			}
		}
		if (at < 0) {
			var lines = String(quote || "").split("\\n"), cands = [];
			for (var li = 0; li < lines.length; li++) {
				var line = locNeedle(lines[li]);
				if (line.length >= 24) cands.push(line);
			}
			cands.sort(function (a, b) { return b.length - a.length; });
			for (var c = 0; c < cands.length && at < 0; c++) {
				var lineAt = norm.text.indexOf(cands[c]);
				if (lineAt >= 0) { at = lineAt; hit = cands[c]; }
			}
		}
		if (at < 0 || !hit) return null;
		var endNorm = at + hit.length;
		if (endNorm > norm.text.length) endNorm = norm.text.length;
		var startRaw = norm.map[at];
		var lastRaw = norm.map[endNorm - 1];
		if (startRaw == null || lastRaw == null) return null;
		var a = locNodeAt(idx, startRaw);
		var b = locNodeAt(idx, lastRaw + 1);
		if (!a.node || !b.node) return null;
		var range = null;
		try {
			range = document.createRange();
			range.setStart(a.node, a.offset);
			range.setEnd(b.node, b.offset);
		} catch (err) { return null; }
		if (range.collapsed) return null;
		if (!contentEl.contains(range.commonAncestorContainer)) return null;
		return range;
	}

	function locBlock(node) {
		if (!node) return null;
		var el = node.nodeType === 3 ? node.parentNode : node;
		if (!el || !el.closest) return null;
		var block = el.closest(LOC_BLOCK);
		if (block && contentEl.contains(block)) return block;
		var cur = el;
		while (cur && cur.parentNode && cur.parentNode !== contentEl) cur = cur.parentNode;
		return cur && cur !== contentEl && contentEl.contains(cur) ? cur : null;
	}

	// A single rewritten sentence breaks the whole-quote match and every long prefix of it:
	// fall back to the clauses that are still verbatim, longest first, which still point
	// at the paragraph the agent edited.
	function locClauses(quote) {
		var parts = String(quote || "").split(/[，,。.；;！!？?、：:\\n]/);
		var out = [];
		for (var i = 0; i < parts.length; i++) {
			var needle = locNeedle(parts[i]);
			if (needle.length >= LOC_MIN) out.push(needle);
		}
		out.sort(function (a, b) { return b.length - a.length; });
		return out;
	}

	// Blocks (1-2) the quote covers: the revision wash marks whole paragraphs, which
	// reads better than a thin inline highlight.
	function locateBlocks(idx, quote) {
		var out = [], seen = [];
		var range = locRange(idx, quote);
		if (range) {
			var a = locBlock(range.startContainer);
			var b = locBlock(range.endContainer);
			if (a) { out.push(a); seen.push(a); }
			if (b && b !== a) out.push(b);
			return out;
		}
		var clauses = locClauses(quote);
		// REV_MAX_BLOCKS is declared further down but hoisted: fall back instead of relying
		// on assignment order, so the clause pass can never silently match nothing.
		var cap = REV_MAX_BLOCKS || 40;
		for (var c = 0; c < clauses.length && out.length < cap; c++) {
			var hit = null;
			try { hit = locRange(idx, clauses[c]); } catch (err) { hit = null; }
			if (!hit) continue;
			var block = locBlock(hit.startContainer);
			if (!block || seen.indexOf(block) >= 0) continue;
			seen.push(block);
			out.push(block);
		}
		return out;
	}

	function highlightByLocator(id, quote) {
		if (!contentEl || !quote || String(quote).length < LOC_MIN) return false;
		var idx = null;
		try { idx = locIndex(contentEl); } catch (err) { return false; }
		if (idx.raw.length > LOC_MAX_RAW) return false;
		var range = null;
		try { range = locRange(idx, quote); } catch (err) { return false; }
		if (!range) return false;
		// Never nest a mark inside another question's mark: the card is enough there.
		var holder = range.startContainer && range.startContainer.parentNode;
		var other = holder && holder.closest ? holder.closest("mark.mdp-qa-hl") : null;
		if (other && other.getAttribute("data-qa") !== id) return false;
		return highlightRange(id, range);
	}

	function cardInnerHtml(entry) {
		var answered = !!entry.answerHtml;
		var time = answered && entry.answeredAt ? fmtTime(entry.answeredAt) : "";
		// "send" = the batch POST is still in flight, true = waiting for the reply.
		var sending = entry.pending === "send";
		var wait = sending ? T.qaWaitingSend : progressLabel(T.qaWaiting);
		var snippet = sending ? "" : progressSnippet();
		return '<div class="qa-head"><span class="qa-badge">' + esc(T.qaBadge) + '</span><span class="qa-time">' + esc(time) + "</span></div>"
			+ '<div class="qa-quote"><span class="qa-label">' + esc(T.qaLabelQuote) + "</span>" + esc(entry.quote) + "</div>"
			+ '<div class="qa-q"><span class="qa-label">' + esc(T.qaLabelQuestion) + "</span>" + esc(entry.question) + "</div>"
			+ (answered
				? '<div class="qa-a">' + entry.answerHtml + '</div><button type="button" class="qa-more" hidden>' + esc(T.qaViewFull) + "</button>"
				: '<div class="qa-wait"><span class="qa-pulse"></span><span class="qa-wait-text">' + esc(wait) + "</span>"
					+ '<span class="qa-prog-snippet"' + (snippet ? "" : " hidden") + ">" + esc(snippet) + "</span></div>");
	}

	function buildCard(id, entry) {
		var card = document.createElement("div");
		card.className = "qa-card" + (entry.answerHtml ? "" : " pending");
		card.setAttribute("data-qa", id);
		card.innerHTML = cardInnerHtml(entry);
		return card;
	}

	function refreshCard(id) {
		var entry = qaState[id];
		if (!entry) return;
		if (entry.answerHtml) entry.pending = false;
		var card = qaRail.querySelector('.qa-card[data-qa="' + id + '"]');
		if (!card) return;
		card.classList.toggle("pending", !entry.answerHtml);
		card.innerHTML = cardInnerHtml(entry);
		updateCardClamp(card);
		layoutQaCards();
	}

	/* Long-reply clamping + full-text modal.
   Answers longer than the CSS line clamp (-webkit-line-clamp: 6) get an
   ellipsis and a "view full text" button; clicking it opens a centered
   modal with the complete reply. Measurement trick: apply the clamp,
   compare scrollHeight (full content) against clientHeight (clamped
   viewport); a real difference means content is actually hidden. */
	function updateCardClamp(card) {
		var a = card.querySelector(".qa-a");
		var btn = card.querySelector(".qa-more");
		if (!a) { if (btn) btn.hidden = true; return; }
		a.classList.add("clampable");
		a.classList.add("is-clamped");
		var clamped = a.scrollHeight - a.clientHeight > 2;
		a.classList.toggle("is-clamped", clamped);
		if (btn) btn.hidden = !clamped;
	}

	function updateAllQaClamp() {
		if (!qaRail) return;
		var cards = qaRail.children;
		for (var i = 0; i < cards.length; i++) updateCardClamp(cards[i]);
	}

	var qaModal = document.getElementById("qaModal");
	var qaModalQuote = document.getElementById("qaModalQuote");
	var qaModalBody = document.getElementById("qaModalBody");
	var QA_READ_HOLD = 3000;
	var QA_READ_FADE = 800;
	var qaReadTimers = [];

	function clearQaReadTimers() {
		for (var i = 0; i < qaReadTimers.length; i++) clearTimeout(qaReadTimers[i]);
		qaReadTimers = [];
	}

	function unwrapQaReadMarks(rootEl) {
		if (!rootEl) return;
		var marks = rootEl.querySelectorAll("mark.qa-read");
		for (var i = 0; i < marks.length; i++) {
			var mark = marks[i];
			var parent = mark.parentNode;
			if (!parent) continue;
			while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
			parent.removeChild(mark);
			if (parent.normalize) parent.normalize();
		}
	}

	// Code headers are controls, not reply text. Excluding them keeps the same
	// content offset before and after enhanceCode adds labels/copy buttons.
	function answerContentText(node) {
		var parent = node.parentNode;
		return parent && parent.closest && parent.closest(".code-head")
			? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
	}

	/* Older engines without caret-from-point still get a line-accurate prefix.
	   Range rects retain the geometry of clamped content even below the clip. */
	function geometryAnswerPrefix(a, bottom) {
		var walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT, answerContentText);
		var range = document.createRange();
		var total = 0, node;
		while ((node = walker.nextNode())) {
			var length = node.nodeValue.length;
			if (!length) continue;
			range.selectNodeContents(node);
			var rects = range.getClientRects();
			if (!rects.length) { total += length; continue; }
			var first = rects[0], last = rects[rects.length - 1];
			if (first.top >= bottom - 1) return total;
			if (last.bottom <= bottom + 1) { total += length; continue; }
			var low = 0, high = length;
			while (low < high) {
				var mid = Math.ceil((low + high) / 2);
				range.setStart(node, 0);
				range.setEnd(node, mid);
				var prefixRects = range.getClientRects();
				var endRect = prefixRects[prefixRects.length - 1];
				if (endRect && endRect.top < bottom - 1) low = mid;
				else high = mid - 1;
			}
			return total + low;
		}
		return total;
	}

	/* Return the UTF-16 text offset immediately after what the clamp actually
	   showed. Hit-testing the last line also excludes glyphs replaced by the
	   ellipsis; a character count derived from answerHtml cannot do that. */
	function visibleAnswerPrefix(a) {
		if (!a || !a.classList.contains("is-clamped")) return 0;
		var bounds = a.getBoundingClientRect();
		if (bounds.width <= 0 || bounds.height <= 0) return 0;
		var caret = null;
		try {
			if (document.caretRangeFromPoint) {
				caret = document.caretRangeFromPoint(bounds.right - 1, bounds.bottom - 1);
			} else if (document.caretPositionFromPoint) {
				var pos = document.caretPositionFromPoint(bounds.right - 1, bounds.bottom - 1);
				if (pos) {
					caret = document.createRange();
					caret.setStart(pos.offsetNode, pos.offset);
					caret.collapse(true);
				}
			}
			if (caret && a.contains(caret.startContainer)) {
				var prefix = document.createRange();
				prefix.selectNodeContents(a);
				prefix.setEnd(caret.startContainer, caret.startOffset);
				var fragment = prefix.cloneContents();
				var heads = fragment.querySelectorAll(".code-head");
				for (var i = 0; i < heads.length; i++) heads[i].parentNode.removeChild(heads[i]);
				return fragment.textContent.length;
			}
		} catch (err) { /* fall through to geometry */ }
		return geometryAnswerPrefix(a, bounds.bottom);
	}

	/* Mark text nodes individually so a prefix can cross paragraphs, inline
	   formatting and code spans without extracting or rebuilding block DOM. */
	function markAnswerPrefix(rootEl, length) {
		if (length <= 0) return;
		var walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, answerContentText);
		var nodes = [], node;
		while ((node = walker.nextNode())) nodes.push(node);
		var remaining = length;
		for (var i = 0; i < nodes.length && remaining > 0; i++) {
			node = nodes[i];
			var take = Math.min(node.nodeValue.length, remaining);
			remaining -= take;
			// HTML marks are not valid SVG children; leave diagram labels intact.
			if (!take || (node.parentNode && node.parentNode.namespaceURI === "http://www.w3.org/2000/svg")) continue;
			if (take < node.nodeValue.length) node.splitText(take);
			var mark = document.createElement("mark");
			mark.className = "qa-read";
			node.parentNode.insertBefore(mark, node);
			mark.appendChild(node);
		}
	}

	function openQaModal(id, answerEl) {
		var entry = qaState[id];
		if (!entry || !entry.answerHtml || !qaModal) return;
		clearQaReadTimers();
		qaModalBody.classList.remove("qa-read-fade");
		var readLength = answerEl ? visibleAnswerPrefix(answerEl) : 0;
		// Clone the measured DOM, not just its character count: code enhancement may
		// already have added buttons/spans to the card, and cloneNode keeps the same
		// text-node offsets regardless of when that enhancement ran.
		var fullAnswer = answerEl ? answerEl.cloneNode(true) : null;
		qaModalQuote.innerHTML = '<span class="qa-label">' + esc(T.qaLabelQuote) + "</span>" + esc(entry.quote);
		qaModalBody.innerHTML = "";
		if (fullAnswer) {
			while (fullAnswer.firstChild) qaModalBody.appendChild(fullAnswer.firstChild);
		} else {
			qaModalBody.innerHTML = entry.answerHtml;
		}
		// cloneNode does not copy the copy-button listeners; recreate those buttons
		// through enhanceCode instead of leaving cloned, inert controls in the modal.
		var oldCopyButtons = qaModalBody.querySelectorAll(".copy-btn");
		for (var i = 0; i < oldCopyButtons.length; i++) oldCopyButtons[i].parentNode.removeChild(oldCopyButtons[i]);
		// Enhance first: syntax highlighting rebuilds unenhanced <code> DOM and
		// would erase marks inserted before it. Header text is excluded above.
		try { enhanceCode(qaModalBody); enhanceMedia(qaModalBody); } catch (err) { /* copy buttons are a nice-to-have */ }
		markAnswerPrefix(qaModalBody, readLength);
		qaModalBody.scrollTop = 0;
		qaModal.classList.add("show");
		document.body.style.overflow = "hidden";
		if (qaModalBody.querySelector("mark.qa-read")) {
			qaReadTimers.push(setTimeout(function () {
				qaModalBody.classList.add("qa-read-fade");
			}, QA_READ_HOLD));
			qaReadTimers.push(setTimeout(function () {
				unwrapQaReadMarks(qaModalBody);
				qaModalBody.classList.remove("qa-read-fade");
			}, QA_READ_HOLD + QA_READ_FADE));
		}
	}

	function closeQaModal() {
		if (!qaModal) return;
		clearQaReadTimers();
		if (qaModalBody) qaModalBody.classList.remove("qa-read-fade");
		qaModal.classList.remove("show");
		document.body.style.overflow = "";
	}

	if (qaModal) {
		qaModal.addEventListener("click", function (e) { if (e.target === qaModal) closeQaModal(); });
		var qaModalCloseBtn = document.getElementById("qaModalClose");
		if (qaModalCloseBtn) qaModalCloseBtn.addEventListener("click", closeQaModal);
		document.addEventListener("keydown", function (e) {
			if (e.key === "Escape" && qaModal.classList.contains("show")) closeQaModal();
		});
		// Cards re-render their innerHTML on refresh/lang switch, so delegate.
		qaRail.addEventListener("click", function (e) {
			var btn = e.target && e.target.closest ? e.target.closest(".qa-more") : null;
			if (!btn || btn.hidden) return;
			var card = btn.closest(".qa-card");
			if (card) openQaModal(card.getAttribute("data-qa"), card.querySelector(".qa-a"));
		});
	}

	function anchorY(id) {
		var m = contentEl.querySelector('mark[data-qa="' + id + '"]');
		if (!m) return 0;
		// Both rects are measured in the same frame, so page scroll cancels out in the delta;
		// no scrollY compensation is needed.
		var mr = m.getBoundingClientRect();
		return mr.top - qaRail.getBoundingClientRect().top;
	}

	function layoutQaCards() {
		// Guard: this function may run before the Q&A section assigns qaRail/contentEl
		// (e.g. setScale during font-size init); bail out instead of throwing a TypeError
		// that would abort the whole IIFE.
		if (!qaRail || !contentEl) return;
		// The rail's right edge stops QA_RAIL_GAP left of the article card; cards stretch
		// left into the viewport margin (capped at 560px). In narrow windows the rail keeps
		// at least QA_RAIL_MIN width and the layout is tagged qa-tight so the cards can fall
		// back to a deliberately floating treatment instead of silently colliding.
		// Recalculated by this function on resize.
		var QA_RAIL_GAP = 32;    // breathing room between the rail and the article card
		var QA_RAIL_MIN = 280;   // classic floor: below this the rail would overlap the card
		var QA_RAIL_EDGE = 12;   // never closer than this to the viewport's left edge
		var layoutRect = layoutEl.getBoundingClientRect();
		var contentRect = contentEl.getBoundingClientRect();
		var railRight = contentRect.left - QA_RAIL_GAP;
		var avail = railRight - QA_RAIL_EDGE;              // widest rail that still fits inside the viewport
		var width = Math.round(Math.min(Math.max(avail, QA_RAIL_MIN), 560));
		layoutEl.classList.toggle("qa-tight", avail < QA_RAIL_MIN);
		qaRail.style.width = width + "px";
		qaRail.style.left = Math.max(railRight - width - layoutRect.left, QA_RAIL_EDGE - layoutRect.left) + "px";
		qaStackTop = 0;
		var cards = qaRail.children;
		/* No style.top writes here: transform never invalidates layout, so the offsetHeight
		   reads below stay cheap and the position change is the only thing that animates. */
		for (var i = 0; i < cards.length; i++) {
			var id = cards[i].getAttribute("data-qa");
			var top = Math.max(anchorY(id), qaStackTop);
			cards[i].style.transform = "translateY(" + top + "px)";
			qaStackTop = top + cards[i].offsetHeight + 12;
		}
	}

	// Idempotent by id: the batch POST response and the SSE echo race, whichever lands
	// first creates the card and the loser only fills the fields it lacks.
	function addQa(entry, range) {
		if (!entry || !entry.id) return;
		var known = qaState[entry.id];
		if (known) {
			var changed = false;
			if (entry.quote && !known.quote) {
				known.quote = entry.quote;
				changed = true;
				highlightByText(entry.id, entry.quote);
			}
			if (entry.question && !known.question) { known.question = entry.question; changed = true; }
			if (entry.answerHtml && !known.answerHtml) {
				known.answerHtml = entry.answerHtml;
				known.answeredAt = entry.answeredAt;
				known.pending = false;
				changed = true;
			}
			if (entry.pending === true && known.pending === "send") { known.pending = true; changed = true; }
			if (changed) refreshCard(entry.id);
			return;
		}
		qaState[entry.id] = entry;
		// Pending cards need the rail as well, otherwise the first reply would appear in a
		// rail that the layout still treats as empty.
		layoutEl.classList.add("with-qa");
		var ok = false;
		if (range) ok = highlightRange(entry.id, range);
		if (!ok) highlightByText(entry.id, entry.quote);
		var freshCard = buildCard(entry.id, entry);
		freshCard.setAttribute("data-fresh", "");
		qaRail.appendChild(freshCard);
		updateCardClamp(freshCard);
		layoutQaCards();
		requestAnimationFrame(function () { freshCard.removeAttribute("data-fresh"); });
	}

	function restoreQaHighlights() {
		for (var id in qaState) {
			if (Object.prototype.hasOwnProperty.call(qaState, id)) highlightByText(id, qaState[id].quote);
		}
		layoutQaCards();
	}
	window.addEventListener("resize", function () { layoutQaCards(); updateAllQaClamp(); });

	/* ---------- stashed queues (batch ask / batch revise) ---------- */

	// The queue lives entirely in this browser: localStorage keyed by document id plus a
	// schema tag, so a reload keeps unsent items. Every mutation goes through qsave.
	var QKIND = ["ask", "rev"];
	// cap per kind: MUST stay equal to MAX_BATCH_ITEMS in server.ts, because sendQueue
	// submits the whole queue as one batch and the server rejects anything larger.
	var QCAP = 20;
	var QTEXT_MAX = 4000;            // one quote/comment
	var QSTORE_VER = "v1";
	var QS = { ask: [], rev: [] };
	var QBUSY = { ask: false, rev: false };
	var QMEM = {};                   // last payload, used when localStorage is unavailable
	var PANELMODE = "ask";

	// Revision flash timing. The server timestamp is the anchor, so a frame that arrives
	// late (or is replayed after an update) still fades out on the same schedule.
	var REV_HOLD = 2200;             // full-strength hold before the fade starts
	var REV_WINDOW = 3000;           // whole flash lifetime
	var REV_MAX_Q = 20;              // max quotes replayed per batch
	var REV_MAX_BLOCKS = 40;         // max blocks washed per batch
	var REV_RELOAD_MS = 60000;       // reload: replay only a batch this fresh
	var REV_TOAST_RELOAD_MS = 5000;  // ... and announce it only when it is very fresh
	var REVSTATE = null;
	var REVLASTSIG = "";
	var REVTIMERS = [];

	var queueGroup = document.getElementById("queueGroup");
	var askQueueBtn = document.getElementById("askQueueBtn");
	var revQueueBtn = document.getElementById("revQueueBtn");
	var askQueueBadge = document.getElementById("askQueueBadge");
	var revQueueBadge = document.getElementById("revQueueBadge");
	var askQueueLabel = document.getElementById("askQueueLabel");
	var revQueueLabel = document.getElementById("revQueueLabel");

	function qstoreKey(kind) {
		return "mdp." + (kind === "ask" ? "qaQueue" : "revQueue") + "." + QSTORE_VER + "." + (DOC.docId || "doc");
	}

	// Accept only well-formed items: a corrupted entry must not throw on every boot.
	function qstrip(list) {
		var out = [];
		if (!list || !list.length) return out;
		for (var i = 0; i < list.length && out.length < QCAP; i++) {
			var it = list[i];
			if (!it || typeof it !== "object") continue;
			var id = String(it.id || "");
			if (!id) continue;
			var quote = String(it.quote == null ? "" : it.quote).slice(0, QTEXT_MAX);
			var text = String(it.text == null ? "" : it.text).slice(0, QTEXT_MAX);
			// An empty quote or comment is not a queue item: drop it rather than send it.
			if (!quote.trim() || !text.trim()) continue;
			out.push({
				id: id,
				quote: quote,
				text: text,
				at: Number(it.at) || 0,
			});
		}
		return out;
	}

	function qload(kind) {
		var raw = null;
		try { raw = window.localStorage.getItem(qstoreKey(kind)); } catch (e) { raw = null; }
		if (raw == null) raw = QMEM[kind] || null;
		if (!raw) return [];
		var parsed = null;
		try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
		return qstrip(parsed && parsed.items);
	}

	// Persisting is best-effort: a quota error or private mode degrades to the in-memory copy
	// instead of losing the interaction.
	function qsave(kind) {
		QS[kind] = qstrip(QS[kind]);
		var payload = JSON.stringify({ v: 1, docId: DOC.docId || "", items: QS[kind] });
		QMEM[kind] = payload;
		try { window.localStorage.setItem(qstoreKey(kind), payload); } catch (e) { /* memory only */ }
	}

	function qnewId() {
		return "q" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
	}

	function qcount(kind) {
		return QS[kind] ? QS[kind].length : 0;
	}

	function qpush(kind, quote, text) {
		if (!QS[kind]) return false;
		if (qcount(kind) >= QCAP) { toast(T.queueFull); return false; }
		QS[kind].push({
			id: qnewId(),
			quote: String(quote || "").slice(0, QTEXT_MAX),
			text: String(text || "").slice(0, QTEXT_MAX),
			at: Date.now(),
		});
		qsave(kind);
		qrender();
		return true;
	}

	// The server re-ids every item it accepts, so a sent batch cannot be dropped by the
	// ids it returns. Drop the local entries that were actually sent instead: a qsave in
	// the meantime re-materializes the stored objects, so match on the local id, never on
	// object identity.
	function qdropItems(kind, items) {
		if (!QS[kind] || !items || !items.length) return;
		var ids = [];
		for (var i = 0; i < items.length; i++) {
			var it = items[i];
			if (!it) continue;
			var id = typeof it === "string" ? it : String(it.id || "");
			if (id) ids.push(id);
		}
		if (!ids.length) return;
		var rest = [];
		for (var j = 0; j < QS[kind].length; j++) {
			if (ids.indexOf(QS[kind][j].id) < 0) rest.push(QS[kind][j]);
		}
		QS[kind] = rest;
		qsave(kind);
		qrender();
	}

	function qloadAndRender(kind) {
		QS[kind] = qload(kind);
		qrender();
	}

	// One renderer for both buttons: count badge, disabled/busy state, aria-label and label.
	function qrender() {
		for (var i = 0; i < QKIND.length; i++) {
			var kind = QKIND[i];
			var btn = kind === "ask" ? askQueueBtn : revQueueBtn;
			var badge = kind === "ask" ? askQueueBadge : revQueueBadge;
			var label = kind === "ask" ? askQueueLabel : revQueueLabel;
			var n = qcount(kind);
			var busy = !!QBUSY[kind];
			if (btn) {
				btn.disabled = busy || n === 0;
				if (busy) btn.setAttribute("aria-busy", "true"); else btn.removeAttribute("aria-busy");
				btn.setAttribute("aria-label", String((kind === "ask" ? T.queueAskAria : T.queueRevAria) || "").replace("{n}", String(n)));
			}
			if (badge) {
				badge.textContent = n > 99 ? "99+" : String(n);
				badge.hidden = n === 0;
			}
			if (label) label.textContent = busy ? T.queueSending : (kind === "ask" ? T.queueAskBtn : T.queueRevBtn);
		}
	}

	function addQaPending(item) {
		if (!item || !item.id) return;
		addQa({
			id: item.id,
			quote: item.quote || "",
			question: item.question || "",
			answerHtml: item.answerHtml || null,
			askedAt: item.askedAt || Date.now(),
			answeredAt: item.answeredAt || null,
			pending: !item.answerHtml,
		});
	}

	// A card created from the SSE echo shows "sending" until the POST settles.
	function settlePending() {
		for (var id in qaState) {
			if (!Object.prototype.hasOwnProperty.call(qaState, id)) continue;
			if (qaState[id].pending === "send") { qaState[id].pending = true; refreshCard(id); }
		}
	}

	function sendQueue(kind) {
		if (QBUSY[kind] || !qcount(kind)) return;
		var url = kind === "ask" ? askBatchUrl : reviseUrl;
		if (!url) return;
		var source = QS[kind];
		var items = [];
		for (var i = 0; i < source.length; i++) {
			items.push(kind === "ask"
				? { quote: source[i].quote, question: source[i].text }
				: { quote: source[i].quote, comment: source[i].text });
		}
		QBUSY[kind] = true;
		qrender();
		announce(T.queueSending);
		fetch(url, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ items: items }),
		}).then(function (res) {
			if (markAuthFromResponse(res)) throw new Error("auth");
			if (!res.ok) throw new Error("http " + res.status);
			return res.json();
		}).then(function (data) {
			// HTTP 200 with ok:false is a rejected batch, not a success: keep the queue.
			if (!data || data.ok === false) throw new Error("rejected");
			var accepted = data.items && data.items.length ? data.items : null;
			if (accepted) {
				for (var j = 0; j < accepted.length; j++) {
					if (kind === "ask") addQaPending(accepted[j]);
				}
			}
			// The batch is created in submission order, so a shorter response means the tail
			// was rejected: only the matching prefix of the sent snapshot leaves the queue.
			// A response without items counts as "all accepted" (revise rejects as a whole).
			var take = accepted ? Math.min(accepted.length, source.length) : source.length;
			qdropItems(kind, source.slice(0, take));
			var tpl = kind === "ask" ? T.queueAskSent : T.queueRevSent;
			toast(String(tpl || "").replace("{n}", String(take)));
		}).catch(function () {
			// A failure keeps the queue intact so nothing typed is lost.
			toast(authFailed ? tx("authFailToast") : T.queueSendFail);
		}).then(function () {
			QBUSY[kind] = false;
			qrender();
			if (kind === "ask") settlePending();
		});
	}

	/* revision-complete wash: locate the quoted blocks and fade them out */

	function clearFlash() {
		for (var i = 0; i < REVTIMERS.length; i++) clearTimeout(REVTIMERS[i]);
		REVTIMERS = [];
		if (!contentEl) return;
		var marks = contentEl.querySelectorAll(".rev-flash, .rev-fade");
		for (var j = 0; j < marks.length; j++) marks[j].classList.remove("rev-flash", "rev-fade");
	}

	function revFresh() {
		return !!(REVSTATE && REVSTATE.items && REVSTATE.items.length && (Date.now() - REVSTATE.at) < REV_WINDOW);
	}

	function flashRevision() {
		if (!revFresh() || !contentEl) return;
		clearFlash();
		var elapsed = Math.max(0, Date.now() - REVSTATE.at);
		var hold = Math.max(0, REV_HOLD - elapsed);
		var total = Math.max(0, REV_WINDOW - elapsed);
		if (total <= 0) return;
		var blocks = [], seen = [];
		try {
			var idx = locIndex(contentEl);
			if (idx.raw.length <= LOC_MAX_RAW) {
				for (var i = 0; i < REVSTATE.items.length && i < REV_MAX_Q && blocks.length < REV_MAX_BLOCKS; i++) {
					var found = [];
					try { found = locateBlocks(idx, REVSTATE.items[i]); } catch (e1) { found = []; }
					for (var j = 0; j < found.length && blocks.length < REV_MAX_BLOCKS; j++) {
						if (found[j] && seen.indexOf(found[j]) < 0) {
							seen.push(found[j]);
							blocks.push(found[j]);
						}
					}
				}
			}
		} catch (e) { blocks = []; }
		// No node reference is cached: applyUpdate replaces the article wholesale, so every
		// replay locates its blocks again.
		for (var k = 0; k < blocks.length; k++) {
			(function (node) {
				node.classList.add("rev-flash");
				if (hold > 0) REVTIMERS.push(setTimeout(function () { node.classList.add("rev-fade"); }, hold));
				REVTIMERS.push(setTimeout(function () {
					node.classList.remove("rev-flash");
					node.classList.remove("rev-fade");
				}, total));
			})(blocks[k]);
		}
	}

	function applyRevision(batchId, quotes, at) {
		var now = Date.now();
		var stamp = Number(at) || now;
		// Clock skew or an old frame still lands on a sane schedule.
		if (!isFinite(stamp) || stamp > now + 5000) stamp = now;
		var items = [];
		if (quotes && quotes.length) {
			for (var i = 0; i < quotes.length && items.length < REV_MAX_Q; i++) {
				if (typeof quotes[i] === "string" && quotes[i]) items.push(quotes[i]);
			}
		}
		REVSTATE = { batchId: batchId == null ? "" : String(batchId), items: items, at: stamp };
		flashRevision();
	}

	/* selection interaction: floating ask/revise bar + one shared panel */

	var selBar = document.getElementById("qaSelBar");
	var selBtn = document.getElementById("qaSelBtn");
	var revSelBtn = document.getElementById("revSelBtn");
	var askPanel = document.getElementById("askPanel");
	var panelTitle = document.getElementById("qaPanelTitle");
	var panelQuote = document.getElementById("qaPanelQuote");
	var panelInput = document.getElementById("qaPanelInput");
	var panelStash = document.getElementById("qaPanelStash");
	var selTimer = null;
	var pendingRange = null;
	var pendingQuote = "";

	// The bar carries the position so both actions share one anchor; the buttons cancel
	// their mousedown so the selection survives the click.
	function updateSelBar() {
		if (!selBar) return;
		if (!canAsk && !canRev) { selBar.hidden = true; return; }
		if (askPanel && !askPanel.hidden) return;
		var sel = window.getSelection();
		if (!sel || sel.isCollapsed || !sel.rangeCount) { selBar.hidden = true; return; }
		var range = sel.getRangeAt(0);
		if (!range || !range.commonAncestorContainer || !contentEl.contains(range.commonAncestorContainer)) { selBar.hidden = true; return; }
		var text = sel.toString();
		if (!text || !text.trim()) { selBar.hidden = true; return; }
		pendingRange = range.cloneRange();
		pendingQuote = text;
		var rect = range.getBoundingClientRect();
		selBar.style.top = (rect.bottom + window.scrollY + 8) + "px";
		selBar.style.left = Math.max(8, rect.left + window.scrollX) + "px";
		selBar.hidden = false;
	}

	function setPanelMode(mode) {
		PANELMODE = mode === "rev" ? "rev" : "ask";
		if (askPanel) askPanel.setAttribute("data-mode", PANELMODE);
		if (panelTitle) {
			panelTitle.setAttribute("data-i18n", PANELMODE === "rev" ? "panelTitleRev" : "panelTitleAsk");
			panelTitle.textContent = PANELMODE === "rev" ? T.panelTitleRev : T.panelTitleAsk;
		}
		if (panelInput) {
			panelInput.setAttribute("data-i18n-placeholder", PANELMODE === "rev" ? "panelRevPlaceholder" : "qaPanelPlaceholder");
			panelInput.placeholder = PANELMODE === "rev" ? T.panelRevPlaceholder : T.qaPanelPlaceholder;
		}
		// Stash needs a batch endpoint; revise has no single-item fallback.
		if (panelStash) panelStash.hidden = PANELMODE === "rev" ? !reviseUrl : !askBatchUrl;
	}

	function closePanel(refocus) {
		if (!askPanel) return;
		askPanel.hidden = true;
		pendingRange = null;
		if (selBar) selBar.hidden = true;
		// Closing ends the interaction: drop the selection so the toolbar does not pop
		// back up on the next selectionchange tick.
		try {
			var liveSel = window.getSelection();
			if (liveSel) liveSel.removeAllRanges();
		} catch (e) { /* selection API unavailable */ }
		if (refocus && contentEl) {
			try { contentEl.focus({ preventScroll: true }); } catch (e) { /* focus is best-effort */ }
		}
	}

	function openPanel(mode) {
		if (!askPanel || !panelInput) return;
		setPanelMode(mode);
		if (selBar) selBar.hidden = true;
		panelQuote.textContent = pendingQuote.length > 120 ? pendingQuote.slice(0, 120) + "\u2026" : pendingQuote;
		panelInput.value = "";
		// Narrow screens use the CSS bottom drawer; an inline top/left would win over it.
		if (window.innerWidth && window.innerWidth <= 720) {
			askPanel.style.top = "";
			askPanel.style.left = "";
		} else if (selBar) {
			askPanel.style.top = selBar.style.top;
			askPanel.style.left = selBar.style.left;
		}
		askPanel.hidden = false;
		panelInput.focus();
	}

	// Stash the draft into the queue of the current mode (quiet = a send follows).
	function stashPanel(quiet) {
		if (!panelInput) return false;
		var text = String(panelInput.value || "").trim();
		var quote = String(pendingQuote || "").trim();
		if (!text || !quote) { toast(T.panelEmpty); return false; }
		if (!qpush(PANELMODE, quote, text)) return false;
		if (!quiet) toast(PANELMODE === "rev" ? T.stashOkRev : T.stashOkAsk);
		panelInput.value = "";
		return true;
	}

	// "Send" always means stash-then-flush, so a half-typed draft is never lost.
	function submitPanel() {
		if (PANELMODE === "rev") {
			if (!reviseUrl) return;
			if (!stashPanel(true)) return;
			closePanel(true);
			sendQueue("rev");
			return;
		}
		if (!askBatchUrl) {
			// Server without the batch endpoint: keep the old one-shot behaviour.
			if (askUrl) submitAsk();
			return;
		}
		if (!stashPanel(true)) return;
		closePanel(true);
		sendQueue("ask");
	}

	function submitAsk() {
		var q = panelInput.value.trim();
		if (!q || !pendingQuote) return;
		// Match the server-side trim so the SSE echo can be matched to pendingSubmit.
		var quote = pendingQuote.trim();
		var range = pendingRange;
		pendingSubmit = { quote: quote, question: q, range: range };
		panelInput.disabled = true;
		fetch(askUrl, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ quote: quote, question: q }),
		}).then(function (res) {
			if (markAuthFromResponse(res)) throw new Error("auth");
			if (!res.ok) throw new Error("http " + res.status);
			return res.json();
		}).then(function (data) {
			askPanel.hidden = true;
			pendingSubmit = null;
			if (!qaState[data.id]) addQa({ id: data.id, quote: quote, question: q, answerHtml: null, askedAt: data.askedAt || Date.now(), answeredAt: null, pending: true }, range);
			toast(T.qaAskToast);
		}).catch(function () {
			pendingSubmit = null;
			toast(authFailed ? tx("authFailToast") : T.qaAskFailToast);
		}).then(function () {
			panelInput.disabled = false;
		});
	}

	// Enter first confirms an IME candidate; only a plain Enter should submit.
	// Chromium marks the composition keydown with isComposing/keyCode 229, while
	// Safari can deliver Enter right after compositionend — keep the flag until
	// the next task so that trailing keydown does not fire the send action.
	function bindEnterSend(el, send) {
		var composing = false;
		el.addEventListener("compositionstart", function () { composing = true; });
		el.addEventListener("compositionend", function () {
			setTimeout(function () { composing = false; }, 0);
		});
		el.addEventListener("blur", function () { composing = false; });
		el.addEventListener("keydown", function (e) {
			if (e.key !== "Enter" || e.shiftKey) return;
			if (composing || e.isComposing || e.keyCode === 229) return;
			e.preventDefault();
			send();
		});
	}

	if (canAsk || canRev) {
		if (selBtn) selBtn.hidden = !canAsk;
		if (revSelBtn) revSelBtn.hidden = !canRev;
		if (queueGroup) queueGroup.hidden = false;
		if (askQueueBtn) askQueueBtn.hidden = !askBatchUrl;
		if (revQueueBtn) revQueueBtn.hidden = !reviseUrl;
		// The queue buttons flush their own stash; sendQueue's QBUSY guard is the only lock.
		if (askQueueBtn) askQueueBtn.addEventListener("click", function () { sendQueue("ask"); });
		if (revQueueBtn) revQueueBtn.addEventListener("click", function () { sendQueue("rev"); });
		document.addEventListener("selectionchange", function () {
			clearTimeout(selTimer);
			selTimer = setTimeout(updateSelBar, 160);
		});
		var barBtns = [selBtn, revSelBtn];
		for (var bb = 0; bb < barBtns.length; bb++) {
			if (!barBtns[bb]) continue;
			barBtns[bb].addEventListener("mousedown", function (e) { e.preventDefault(); });
		}
		if (selBtn) selBtn.addEventListener("click", function () { openPanel("ask"); });
		if (revSelBtn) revSelBtn.addEventListener("click", function () { openPanel("rev"); });
		var cancelBtn = document.getElementById("qaPanelCancel");
		if (cancelBtn) cancelBtn.addEventListener("click", function () { closePanel(true); });
		var sendBtn = document.getElementById("qaPanelSend");
		if (sendBtn) sendBtn.addEventListener("click", submitPanel);
		if (panelStash) panelStash.addEventListener("click", function () { if (stashPanel(false)) closePanel(true); });
		if (panelInput) bindEnterSend(panelInput, submitPanel);
		document.addEventListener("keydown", function (e) {
			if (e.key === "Escape" && askPanel && !askPanel.hidden) closePanel(true);
		});
	} else {
		// No endpoint at all: keep every affordance out of the way.
		if (selBar) selBar.hidden = true;
		if (queueGroup) queueGroup.hidden = true;
	}

	// Another tab wrote this document's queue: adopt it unless this tab is mid-send.
	window.addEventListener("storage", function (e) {
		if (!e || !e.key) return;
		var kind = e.key.indexOf("mdp.qaQueue.") === 0 ? "ask" : (e.key.indexOf("mdp.revQueue.") === 0 ? "rev" : "");
		if (!kind || QBUSY[kind]) return;
		if (e.key !== qstoreKey(kind)) return;
		qloadAndRender(kind);
	});

	/* ---------- document chat (bottom conversation with the agent) ---------- */

	// The endpoint's presence decides whether the chat area exists at all: until the
	// server (module A) passes chatUrl there is no DOM here and every entry point below
	// stays dormant instead of failing.
	var chatUrl = DOC.chatUrl || "";
	var chatList = document.getElementById("chatList");
	var chatEmpty = document.getElementById("chatEmpty");
	var chatText = document.getElementById("chatText");
	var chatSend = document.getElementById("chatSend");
	var chatState = {};   // id -> entry; the DOM lists turns newest-first, so ordering uses askedAt

	// Stage line inside a pending wait row (M1). The server pushes one snapshot per flush; the
	// frame never carries thinking text, tool arguments or the reply body.
	function progressLabel(fallback) {
		var p = progState;
		if (!p) return fallback;
		if (p.phase === "thinking") return T.progThinking;
		if (p.phase === "tool") {
			var name = p.tool ? String(p.tool) : "";
			return name ? String(T.progToolName || "").replace("{tool}", name) : T.progTool;
		}
		if (p.phase === "writing") {
			var n = Number(p.chars) || 0;
			if (n <= 0) return T.progWriting;
			return T.progWriting + " · " + String(T.progChars || "").replace("{n}", String(Math.floor(n)));
		}
		return fallback;   // unknown phase (server from another version): plain wait text
	}

	// Text tail of the writing phase; empty for every other phase.
	function progressSnippet() {
		return progState && progState.phase === "writing" ? String(progState.snippet || "") : "";
	}

	// Patch the wait line in place; rebuilding innerHTML per frame would drop the user's
	// selection and re-measure the qa rail. The row stays single-line, so no re-layout.
	function paintWaits(root, selector, fallback) {
		if (!root) return;
		var nodes = root.querySelectorAll(selector);
		for (var i = 0; i < nodes.length; i++) {
			var label = nodes[i].querySelector(".qa-wait-text");
			if (!label) continue;   // card still building: leave it alone
			label.textContent = progressLabel(fallback);
			var snip = nodes[i].querySelector(".qa-prog-snippet");
			if (!snip) continue;
			var text = progressSnippet();
			snip.textContent = text;
			snip.hidden = !text;
		}
	}

	function applyProgress(p) {
		progState = p && p.phase && p.phase !== "idle" ? p : null;
		paintWaits(qaRail, ".qa-card.pending", T.qaWaiting);
		paintWaits(chatList, ".chat-turn.pending", T.chatWaiting);
	}

	function clearProgressView() { progState = null; applyProgress(null); }

	// One turn = the user row plus the agent row, drawn as two full-width alternating rows.
	// Every dynamic string except the pre-rendered *Html fields goes through esc().
	function chatTurnInnerHtml(entry) {
		var answered = !!entry.answerHtml;
		var askedAt = entry.askedAt ? fmtTime(entry.askedAt) : "";
		var answeredAt = answered && entry.answeredAt ? fmtTime(entry.answeredAt) : "";
		// questionHtml is rendered server-side by the same pipeline as answerHtml (raw HTML escaped).
		// esc(question) is the fallback for an older server or a frame that raced ahead of the render.
		var questionBody = entry.questionHtml
			? '<div class="chat-body content">' + entry.questionHtml + "</div>"
			: '<div class="chat-body chat-plain">' + esc(entry.question) + "</div>";
		return '<div class="chat-row you">'
			+ '<div class="chat-meta"><span class="chat-role you" data-i18n="chatYouLabel">' + esc(T.chatYouLabel) + '</span><span class="chat-time">' + esc(askedAt) + "</span></div>"
			+ questionBody
			+ "</div>"
			+ '<div class="chat-row agent">'
			+ '<div class="chat-meta"><span class="chat-role agent" data-i18n="chatAgentLabel">' + esc(T.chatAgentLabel) + '</span><span class="chat-time">' + esc(answeredAt) + "</span></div>"
			+ (answered
				? '<div class="chat-body content">' + entry.answerHtml + "</div>"
				: '<div class="chat-body"><div class="qa-wait"><span class="qa-pulse"></span><span class="qa-wait-text">' + esc(progressLabel(T.chatWaiting)) + "</span>"
					+ '<span class="qa-prog-snippet"' + (progressSnippet() ? "" : " hidden") + ">" + esc(progressSnippet()) + "</span></div></div>")
			+ "</div>";
	}

	// The turn node keeps the class/data attributes that the export clone and refreshChat rely on.
	function buildChatTurn(entry) {
		var turn = document.createElement("div");
		turn.className = "chat-turn" + (entry.answerHtml ? "" : " pending");
		turn.setAttribute("data-chat", entry.id);
		turn.innerHTML = chatTurnInnerHtml(entry);
		return turn;
	}

	// Copy buttons, syntax highlighting and mermaid are scoped to this one turn, so
	// neither the article body nor the qa rail is touched.
	function enhanceChatTurn(turn) {
		try { enhanceCode(turn); renderMermaidBlocks(turn, true); enhanceMedia(turn); } catch (e) { /* enhancements are best-effort */ }
	}

	// The newest turn is what "show the new message" means, and where it sits depends on the
	// layout: the drawer reverses the list so it hugs the bottom-edge composer, inline keeps it
	// at the top under the composer. Asking the head turn to reveal itself works for both,
	// while a scroll offset does not - scrollTop maps to opposite ends of a reversed flex
	// container. force = false keeps the old guard: only scroll when the area is on screen, so
	// an arriving answer cannot yank a reader away from the article.
	function chatScrollTop(force) {
		var target = document.getElementById("chat");
		if (!target) return;
		if (!force) {
			var rect = target.getBoundingClientRect();
			var vh = window.innerHeight || 0;
			if (!(rect.top < vh && rect.bottom > 0)) return;
		}
		// The wide-screen rail scrolls independently; reveal its head turn when it overflows
		// (block "end" lands the turn against the scrollport edge the composer sits on).
		if (chatList) {
			var newest = chatList.querySelector(".chat-turn");
			if (newest && chatList.scrollHeight > chatList.clientHeight + 1) {
				try { newest.scrollIntoView({ behavior: motionOK() ? "smooth" : "auto", block: "end", inline: "nearest" }); }
				catch (e) { try { newest.scrollIntoView(); } catch (e2) { /* nothing to reveal */ } }
			}
		}
		try { target.scrollIntoView({ behavior: motionOK() ? "smooth" : "auto", block: "start" }); }
		catch (e) { target.scrollIntoView(); }
	}

	// chatList DOM order is now newest-first; the server still sends entries oldest
	// first (init frame, boot DOC.qa), so insert by askedAt descending instead of
	// appending. Strict "<" keeps same-millisecond ties in arrival order.
	function insertChatTurn(turn, entry) {
		var turns = chatList.querySelectorAll(".chat-turn");
		for (var i = 0; i < turns.length; i++) {
			var other = chatState[turns[i].getAttribute("data-chat")];
			if (other && other.askedAt < entry.askedAt) {
				chatList.insertBefore(turn, turns[i]);
				return;
			}
		}
		chatList.appendChild(turn);
	}

	// Idempotent by id: the SSE echo and the POST response race, whichever lands first wins.
	// quiet = true suppresses entry animation; reveal = false forbids background scrolling.
	function addChat(entry, quiet, reveal) {
		if (!entry || !entry.id || !chatList) return;
		var known = chatState[entry.id];
		if (known) {
			// The SSE echo and the POST response race; whichever lands first wins and
			// the loser only upgrades fields the winner lacked (questionHtml / answer).
			var changed = false;
			if (entry.questionHtml && !known.questionHtml) { known.questionHtml = entry.questionHtml; changed = true; }
			if (entry.answerHtml && !known.answerHtml) {
				known.answerHtml = entry.answerHtml;
				known.answeredAt = entry.answeredAt;
				changed = true;
			}
			if (changed) refreshChat(entry.id);
			return;
		}
		chatState[entry.id] = entry;
		if (chatEmpty) chatEmpty.hidden = true;
		var turn = buildChatTurn(entry);
		if (!quiet) turn.classList.add("chat-enter");
		insertChatTurn(turn, entry);
		enhanceChatTurn(turn);
		if (reveal !== false) chatScrollTop(!quiet);
	}

	function refreshChat(id) {
		var entry = chatState[id];
		if (!entry || !chatList) return;
		var turn = chatList.querySelector('.chat-turn[data-chat="' + id + '"]');
		if (!turn) return;
		// The reply refreshes in place under its question, so this must not scroll: a reader
		// parked further down the reversed timeline would otherwise be yanked around.
		var wasPending = turn.classList.contains("pending");
		turn.classList.toggle("pending", !entry.answerHtml);
		turn.innerHTML = chatTurnInnerHtml(entry);
		if (wasPending && entry.answerHtml) {
			var answer = turn.querySelector(".chat-body.content");
			if (answer) answer.classList.add("chat-answer-enter");
		}
		enhanceChatTurn(turn);
	}

	// Reconnect catch-up: the init frame embeds the whole qa list (oldest first), so feed every
	// chat entry through addChat: unknown ones are ordered into the reversed list, known ones are
	// patched with whatever arrived while this tab was offline.
	function syncChatFromQa(list) {
		if (!chatUrl || !list || !list.length) return;
		for (var i = 0; i < list.length; i++) {
			var item = list[i];
			if (!item || !item.chat || !item.id) continue;
			addChat(item, true, false);
		}
	}

	function sendChat() {
		if (!chatUrl || !chatText) return;
		var msg = String(chatText.value || "").trim();
		if (!msg) return;
		if (msg.length > 2000) { toast(T.chatFailToast); return; }
		chatText.value = "";
		fetch(chatUrl, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ message: msg }),
		}).then(function (res) {
			if (markAuthFromResponse(res)) throw new Error("auth");
			if (!res.ok) throw new Error("http " + res.status);
			return res.json();
		}).then(function (data) {
			// The response is a full payload carrying questionHtml, so the row renders Markdown right
			// away; addChat is idempotent and only patches what the SSE echo (if it won) lacked.
			addChat({
				id: data.id,
				question: data.question || msg,
				questionHtml: data.questionHtml || null,
				answerHtml: null,
				askedAt: data.askedAt || Date.now(),
				answeredAt: null,
				chat: true,
			});
			toast(T.chatAskToast);
			chatScrollTop(true);
		}).catch(function () {
			// Restore the draft so the message is not lost.
			chatText.value = msg;
			toast(authFailed ? tx("authFailToast") : T.chatFailToast);
		});
	}

	if (chatUrl && chatSend) chatSend.addEventListener("click", sendChat);
	if (chatUrl && chatText) bindEnterSend(chatText, sendChat);

	/* ---------- export HTML (offline snapshot: clone -> sanitize -> freeze -> inline images -> download) ---------- */

	var EXPORT_RUNTIME = ${JSON.stringify(EXPORT_JS).replace(/</g, "\\u003c")};

	function removeInClone(clone, ids) {
		for (var i = 0; i < ids.length; i++) {
			var el = clone.querySelector("#" + ids[i]);
			if (el && el.parentNode) el.parentNode.removeChild(el);
		}
	}

	// R7: the topbar subtitle is the absolute source path (the server passes doc.filePath);
	// keep only the file name before sharing the export.
	function baseName(p) {
		var normalized = String(p || "").split(String.fromCharCode(92)).join("/");
		var parts = normalized.split("/");
		while (parts.length > 1 && !parts[parts.length - 1]) parts.pop();
		return parts.length ? parts[parts.length - 1] : normalized;
	}

	// File-name sanitization: filter character by character (no regex inside the template string);
	// illegal characters collapse to a single "-".
	function exportFileName() {
		var titleEl = document.getElementById("docTitle");
		var raw = titleEl ? String(titleEl.textContent || "") : "";
		var out = "";
		var lastDash = false;
		for (var i = 0; i < raw.length && out.length < 60; i++) {
			var ch = raw.charAt(i);
			var code = raw.charCodeAt(i);
			var bad = code < 32 || code === 127 || code === 92 || ch === "/" || ch === ":" ||
				ch === "*" || ch === "?" || ch === '"' || ch === "<" || ch === ">" || ch === "|";
			if (bad || ch === " " || ch === "-") {
				if (lastDash || !out.length) continue;
				out += "-";
				lastDash = true;
				continue;
			}
			out += ch;
			lastDash = false;
		}
		while (out.length && (out.charAt(out.length - 1) === "-" || out.charAt(out.length - 1) === ".")) out = out.slice(0, -1);
		if (!out) out = "document";
		var d = new Date();
		var pad = function (n) { return (n < 10 ? "0" : "") + n; };
		return "md-preview-" + out + "-" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes()) + ".html";
	}

	// mermaid may still be importing + rendering: wait up to 3s, then export anyway
	// (source visible) and report the timeout flag.
	function waitForMermaid() {
		return new Promise(function (resolve) {
			var deadline = Date.now() + 3000;
			var check = function () {
				var loading = document.querySelectorAll('pre.mermaid[data-status="loading"]');
				if (!loading.length) { resolve(false); return; }
				if (Date.now() >= deadline) { resolve(true); return; }
				setTimeout(check, 150);
			};
			check();
		});
	}

	function imageToDataUrl(src) {
		return fetch(src, { credentials: "same-origin" }).then(function (res) {
			if (markAuthFromResponse(res)) throw new Error("auth");
			if (!res.ok) throw new Error("http " + res.status);
			return res.blob();
		}).then(function (blob) {
			return new Promise(function (resolve, reject) {
				var reader = new FileReader();
				reader.onload = function () { resolve(String(reader.result || "")); };
				reader.onerror = function () { reject(reader.error || new Error("read failed")); };
				reader.readAsDataURL(blob);
			});
		});
	}

	// Inline same-origin /asset/<token> images as data URLs; skip data:/http(s):;
	// on failure keep the original src and do not block the export.
	function inlineImages(clone) {
		var imgs = clone.querySelectorAll("img[src]");
		var jobs = [];
		for (var i = 0; i < imgs.length; i++) {
			var src = imgs[i].getAttribute("src") || "";
			if (!src || src.slice(0, 5) === "data:" || src.slice(0, 5) === "http:" || src.slice(0, 6) === "https:") continue;
			(function (el, s) {
				jobs.push(imageToDataUrl(s).then(function (dataUrl) {
					if (dataUrl) el.setAttribute("src", dataUrl);
				}, function () { /* inline failed: keep the original src (may not display offline) */ }));
			})(imgs[i], src);
		}
		return Promise.all(jobs);
	}

	function buildExportDocument() {
		var clone = document.documentElement.cloneNode(true);

		/* 1) Freeze the appearance into concrete values (the export no longer follows system/prefs drift) */
		var theme = root.dataset.theme === "dark" ? "dark" : "light";
		clone.setAttribute("data-theme", theme);
		clone.setAttribute("data-theme-pref", theme);
		clone.removeAttribute("data-theme-hint");
		clone.removeAttribute("data-pref-scale");
		clone.removeAttribute("data-pref-line-height");
		clone.removeAttribute("data-pref-bg");
		clone.removeAttribute("data-msg-mode");
		clone.style.setProperty("--font-scale", String(scale));
		clone.style.setProperty("--line-height", String(lineHeight));
		// Freeze the effective language (including an in-page switch) into the snapshot.
		clone.setAttribute("data-export-i18n", JSON.stringify(T));
		// The snapshot is a document, not an app shell: flatten the article/toc cards.
		clone.setAttribute("data-export", "1");

		/* 2) Strip scripts and online interactions (entries that would surely fail or be wrong offline) */
		var scripts = clone.querySelectorAll("script");
		for (var i = 0; i < scripts.length; i++) scripts[i].parentNode.removeChild(scripts[i]);
		removeInClone(clone, ["exportBtn", "downloadBtn", "qaSelBtn", "revSelBtn", "qaSelBar", "askPanel", "langSeg", "qaModal", "mediaModal", "queueGroup", "revToast"]);
		// The download/export group wrapper goes too: strip only its children and an
		// empty bordered pill survives in the snapshot.
		removeInClone(clone, ["docSeg"]);
		removeInClone(clone, ["chatInput"]);
		// The offline snapshot has no script and no server: a live-looking mode row would lie.
		removeInClone(clone, ["setModeRow", "modeHint"]);
		// Language is frozen at export time, so that row is a dead switch in the snapshot.
		removeInClone(clone, ["setLangRow"]);
		// A popover frozen open in a shared file reads as stuck UI: ship it closed.
		var panelClone = clone.querySelector("#settingsPanel");
		if (panelClone) panelClone.setAttribute("hidden", "");
		var gearClone = clone.querySelector("#settingsBtn");
		if (gearClone) gearClone.setAttribute("aria-expanded", "false");
		var settingsWrapClone = clone.querySelector("#settingsWrap");
		if (settingsWrapClone) settingsWrapClone.removeAttribute("data-open");
		var prog = clone.querySelector(".progress");
		if (prog && prog.parentNode) prog.parentNode.removeChild(prog);
		/* Transient toast state must not be frozen into the snapshot: the
		   "preparing export" toast is on-screen while this clone is taken.
		   Keep the #toast element (the offline runtime reuses it for its own
		   feedback) but clear the showing state and text. */
		var toastClone = clone.querySelector("#toast");
		if (toastClone) {
			toastClone.classList.remove("show");
			toastClone.textContent = "";
		}
		var exportedAt = Date.now();
		clone.setAttribute("data-exported-at", String(exportedAt));
		var pill = clone.querySelector("#livePill");
		if (pill) {
			pill.innerHTML = '<span class="live-dot"></span><span class="live-text">' + esc(T.exportBadge) + esc(fmtTime(exportedAt)) + "</span>";
		}
		var sub = clone.querySelector(".doc-sub");
		if (sub) sub.textContent = baseName(sub.textContent);
		/* The snapshot is shareable: keep the workspace name, drop the absolute path. */
		var cwdClone = clone.querySelector("#docCwd");
		if (cwdClone) {
			cwdClone.removeAttribute("title");
			cwdClone.removeAttribute("aria-label");
			cwdClone.removeAttribute("data-cwd");
		}

		/* 3) QA: keep answered cards as-is; turn waiting ones into a static note (dashed border kept, pulse removed) */
		var waiting = clone.querySelectorAll(".qa-card.pending .qa-wait");
		for (var j = 0; j < waiting.length; j++) waiting[j].textContent = T.qaPendingExport;
		// Long replies are clamped in the live view; the offline export must show
		// them in full, without the "view full text" button.
		var clampedAnswers = clone.querySelectorAll(".qa-a");
		for (var ca = 0; ca < clampedAnswers.length; ca++) clampedAnswers[ca].classList.remove("clampable", "is-clamped");
		var moreBtns = clone.querySelectorAll(".qa-more");
		for (var mb = 0; mb < moreBtns.length; mb++) if (moreBtns[mb].parentNode) moreBtns[mb].parentNode.removeChild(moreBtns[mb]);
		var rail = clone.querySelector("#qaRail");
		if (rail && !rail.querySelector(".qa-card")) {
			if (rail.parentNode) rail.parentNode.removeChild(rail);
			var layoutClone = clone.querySelector("#layout");
			if (layoutClone) layoutClone.classList.remove("with-qa");
		}
		// Layout-state tags are runtime-only: never freeze the squeezed-window decoration
		// (a qa-tight snapshot would carry a lifted shadow that means nothing offline).
		var snapLayout = clone.querySelector("#layout");
		if (snapLayout) snapLayout.classList.remove("qa-tight");

		/* 3b) Chat: an empty conversation leaves no trace; waiting turns become static notes */
		var chatClone = clone.querySelector("#chat");
		if (chatClone && !chatClone.querySelector("#chatList .chat-turn")) {
			if (chatClone.parentNode) chatClone.parentNode.removeChild(chatClone);
		} else if (chatClone) {
			var chatEmptyClone = chatClone.querySelector("#chatEmpty");
			if (chatEmptyClone && chatEmptyClone.parentNode) chatEmptyClone.parentNode.removeChild(chatEmptyClone);
			var pendingTurns = chatClone.querySelectorAll(".chat-turn.pending");
			for (var pt = 0; pt < pendingTurns.length; pt++) {
				pendingTurns[pt].classList.remove("pending");
				var waits = pendingTurns[pt].querySelectorAll(".qa-wait");
				for (var wt = 0; wt < waits.length; wt++) waits[wt].textContent = T.chatPendingExport;
			}
		}

		/* 4) Inject the offline runtime (theme/background/font size/line height/copy/back-to-top) */
		var runtime = document.createElement("script");
		runtime.textContent = EXPORT_RUNTIME;
		clone.querySelector("body").appendChild(runtime);

		/* 5) Inline images + wait for mermaid to settle, then serialize into a single-file HTML */
		return Promise.all([waitForMermaid(), inlineImages(clone)]).then(function (r) {
			return { html: "<!doctype html>\\n" + clone.outerHTML, partial: !!r[0] };
		});
	}

	function exportHtml() {
		var btn = document.getElementById("exportBtn");
		if (btn) { btn.disabled = true; btn.classList.add("busy"); }
		toast(T.exportPreparingToast);
		buildExportDocument().then(function (res) {
			var blob = new Blob([res.html], { type: "text/html;charset=utf-8" });
			var url = URL.createObjectURL(blob);
			var a = document.createElement("a");
			a.href = url;
			a.download = exportFileName();
			document.body.appendChild(a);
			a.click();
			document.body.removeChild(a);
			setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
			toast(res.partial ? T.exportPartialToast : T.exportDoneToast);
		}).catch(function (e) {
			console.warn("[md-preview] export failed:", e);
			toast(T.exportFailToast);
		}).then(function () {
			if (btn) { btn.disabled = false; btn.classList.remove("busy"); }
		});
	}

	var exportBtnEl = document.getElementById("exportBtn");
	if (exportBtnEl) exportBtnEl.addEventListener("click", exportHtml);

	/* ---------- boot ---------- */

	applyLang(lang);
	setScale(scale);
	setLineHeight(lineHeight);
	buildToc(DOC.toc || []);
	enhanceCode(document);
	renderMermaidBlocks(document, true);
	enhanceMedia(document);
	var bootQa = DOC.qa || [];
	for (var bi = 0; bi < bootQa.length; bi++) {
		// quiet = true: hydrating history on load must not yank the page down to the chat area.
		if (bootQa[bi].chat) addChat(bootQa[bi], true); else addQa(bootQa[bi]);
	}
	// Hydrated answer HTML may contain content-level i18n anchors (admonition titles).
	applyStaticStrings();
	// Restore the stashed queues, then replay a recent revision wash: the server sent the
	// timestamp, so a reload still fades on the original schedule.
	qloadAndRender("ask");
	qloadAndRender("rev");
	var bootRev = DOC.revision;
	if (bootRev && bootRev.at && (Date.now() - bootRev.at) <= REV_RELOAD_MS) {
		applyRevision(bootRev.batchId, bootRev.highlights, bootRev.at);
		if ((Date.now() - bootRev.at) <= REV_TOAST_RELOAD_MS) showRevToast(T.reviseDone);
	}
	onScroll();
})();
`;

// Browser-tab icon. Single source of truth for the mark: assets/logo/favicon.svg
// (keep the geometry in sync when either file changes).
const FAVICON_SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#0e1116"/><path d="M144 48h128l140 140v224a44 44 0 0 1-44 44H144a44 44 0 0 1-44-44V92a44 44 0 0 1 44-44Z" fill="#f7f3ea"/><path d="M272 48 412 188H272Z" fill="#4a86f0"/><rect x="148" y="236" width="176" height="38" rx="19" fill="#12161d"/><g fill="#12161d" fill-opacity=".45"><rect x="148" y="312" width="216" height="30" rx="15"/><rect x="148" y="364" width="156" height="30" rx="15"/></g></svg>';
const FAVICON_URI = `data:image/svg+xml,${encodeURIComponent(FAVICON_SVG)}`;

function icon(name: string): string {
	const icons: Record<string, string> = {
		logo:
			'<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h9L20 9.5v9A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5z"/><path d="M14 4v6h6"/><path d="M8 13.5h6M8 16.5h4"/></svg>',
		system:
			'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7"/></svg>',
		gear:
			'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.1"/><path d="M19.1 14.6a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.11a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.11a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.11a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.11a1.7 1.7 0 0 0-1.56 1.03z"/></svg>',
		sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4"/></svg>',
		moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8.2 8.2 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/></svg>',
		up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>',
		download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="M6.5 10.5 12 16l5.5-5.5"/><path d="M4.5 19.5h15"/></svg>',
		export: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 3.5H6.5A1.5 1.5 0 0 0 5 5v14a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V9z"/><path d="M13.5 3.5V9H19"/><path d="M12 17v-6"/><path d="M9.5 13.5 12 11l2.5 2.5"/></svg>',
		chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 15.5A2.5 2.5 0 0 1 17.5 18H9l-4 3v-4A2.5 2.5 0 0 1 3 14.5v-7A2.5 2.5 0 0 1 5.5 5h12A2.5 2.5 0 0 1 20 7.5z"/><path d="M8 10.5h8M8 13.5h5"/></svg>',
		pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z"/><path d="M15 6.5 18.5 10"/></svg>',
	};
	return icons[name] ?? "";
}

// Last path segment of an absolute path, without importing node:path (page.ts stays
// host-independent). A root such as "/" has no segment: fall back to the path itself.
function cwdBase(p: string): string {
	const unified = p.split("\\").join("/");
	const parts = unified.split("/");
	while (parts.length > 1 && !parts[parts.length - 1]) parts.pop();
	const last = parts[parts.length - 1] ?? "";
	return last || p;
}

export function renderPage(options: PageOptions): string {
	const { title, subtitle, bodyHtml, toc, docId, updateUrl, closeUrl, themeHint, prefScale, prefLineHeight, prefBg, prefMessageMode, downloadUrl, prefsUrl, askUrl, askBatchUrl, reviseUrl, revision, chatUrl, mermaidUrl, qa, version, sessionCwd } = options;
	const lang = normalizeLang(options.lang);
	const t = STRINGS[lang];
	const cwdPath = typeof sessionCwd === "string" && sessionCwd.trim() ? sessionCwd : "";
	const cwdName = cwdPath ? cwdBase(cwdPath) : "";
	// Every value that reaches an attribute goes through escapeHtml: a directory name may
	// contain quotes or angle brackets.
	const cwdAttrs = cwdPath
		? ` title="${escapeHtml(cwdPath)}" aria-label="${escapeHtml(`${t.cwdBadge}: ${cwdPath}`)}" data-cwd="${escapeHtml(cwdPath)}"`
		: " hidden";
	const docState = JSON.stringify({ docId, toc, updateUrl, closeUrl, prefsUrl, askUrl, askBatchUrl: askBatchUrl ?? null, reviseUrl: reviseUrl ?? null, revision: revision ?? null, chatUrl: chatUrl ?? null, mermaidUrl: mermaidUrl ?? null, qa: qa ?? [], downloadUrl: downloadUrl ?? null, sessionCwd: sessionCwd ?? null, lang, i18n: STRINGS }).replace(/</g, "\\u003c");
	const hintAttr = themeHint ? ` data-theme-hint="${escapeHtml(themeHint)}"` : "";
	const scaleAttr = typeof prefScale === "number" && isFinite(prefScale) ? ` data-pref-scale="${prefScale}"` : "";
	const lineHeightAttr = typeof prefLineHeight === "number" && isFinite(prefLineHeight) ? ` data-pref-line-height="${prefLineHeight}"` : "";
	const bgAttr = prefBg ? ` data-pref-bg="${escapeHtml(prefBg)}"` : "";
	// Delivery mode for what this page sends: server-rendered value wins; anything else
	// (old server, bad value) degrades to the product default.
	const msgMode: "followUp" | "steer" = prefMessageMode === "steer" ? "steer" : "followUp";
	const msgModeAttr = ` data-msg-mode="${msgMode}"`;
	const msgFollowUp = msgMode === "followUp";

	return `<!doctype html>
<html lang="${t.htmlLang}" data-lang-hint="${lang}"${hintAttr}${scaleAttr}${lineHeightAttr}${bgAttr}${msgModeAttr}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<link rel="icon" type="image/svg+xml" href="${FAVICON_URI}">
<title>${escapeHtml(title)} &middot; ${escapeHtml(t.titleSuffix)}</title>
${THEME_BOOT}
<style>${PAGE_CSS}</style>
</head>
<body>
<div class="progress"><div class="progress-bar" id="progressBar"></div></div>

<header class="topbar" id="topbar">
	<div class="topbar-inner">
		<div class="brand">
			<div class="brand-mark">${icon("logo")}</div>
			<div class="brand-text">
				<div class="doc-title" id="docTitle">${escapeHtml(title)}</div>
				<div class="doc-meta">
					<span class="doc-cwd" id="docCwd"${cwdAttrs}><span class="doc-cwd-label" data-i18n="cwdBadge">${escapeHtml(t.cwdBadge)}</span><span class="doc-cwd-name">${escapeHtml(cwdName)}</span></span>
					<span class="doc-meta-sep" aria-hidden="true">&middot;</span>
					<div class="doc-sub">${escapeHtml(subtitle)}</div>
				</div>
			</div>
		</div>
		<div class="controls">
			<div class="queue-group" id="queueGroup" role="group" aria-label="${escapeHtml(t.queueGroupAria)}" data-i18n-aria="queueGroupAria" hidden>
				<button type="button" class="qbtn" id="askQueueBtn" disabled aria-label="${escapeHtml(t.queueAskBtn)}" title="${escapeHtml(t.queueAskBtn)}" data-i18n-title="queueAskBtn">
					<span class="qbtn-ico" aria-hidden="true">${icon("chat")}</span><span class="qbtn-label" id="askQueueLabel" data-i18n="queueAskBtn">${escapeHtml(t.queueAskBtn)}</span><span class="qbtn-badge" id="askQueueBadge" aria-hidden="true" hidden>0</span>
				</button>
				<button type="button" class="qbtn" id="revQueueBtn" disabled aria-label="${escapeHtml(t.queueRevBtn)}" title="${escapeHtml(t.queueRevBtn)}" data-i18n-title="queueRevBtn">
					<span class="qbtn-ico" aria-hidden="true">${icon("pencil")}</span><span class="qbtn-label" id="revQueueLabel" data-i18n="queueRevBtn">${escapeHtml(t.queueRevBtn)}</span><span class="qbtn-badge" id="revQueueBadge" aria-hidden="true" hidden>0</span>
				</button>
			</div>
			<span class="live-pill" id="livePill" title="${escapeHtml(t.liveSyncTitle)}" data-i18n-title="liveSyncTitle"><span class="live-dot"></span><span class="live-text" data-i18n="liveSyncText">${escapeHtml(t.liveSyncText)}</span></span>
			<div class="seg" id="docSeg" role="group" aria-label="${escapeHtml(t.groupDoc)}" data-i18n-aria="groupDoc">
				<a class="dl-btn" id="downloadBtn" href="${escapeHtml(downloadUrl ?? "#")}" download title="${escapeHtml(t.downloadTitle)}" aria-label="${escapeHtml(t.downloadLabel)}" data-i18n-title="downloadTitle" data-i18n-aria="downloadLabel">${icon("download")}</a>
				<button type="button" class="dl-btn" id="exportBtn" title="${escapeHtml(t.exportTitle)}" aria-label="${escapeHtml(t.exportLabel)}" data-i18n-title="exportTitle" data-i18n-aria="exportLabel">${icon("export")}</button>
			</div>
		</div>

		<div class="settings" id="settingsWrap">
			<button type="button" class="gear-btn" id="settingsBtn" aria-haspopup="dialog" aria-expanded="false" aria-controls="settingsPanel" title="${escapeHtml(t.settingsLabel)}" aria-label="${escapeHtml(t.settingsLabel)}" data-i18n-title="settingsLabel" data-i18n-aria="settingsLabel">${icon("gear")}</button>
			<div class="settings-panel" id="settingsPanel" role="dialog" aria-labelledby="settingsTitle" hidden>
				<div class="settings-head">
					<span class="settings-title" id="settingsTitle" data-i18n="settingsLabel">${escapeHtml(t.settingsLabel)}</span>
					<button type="button" class="settings-close" id="settingsClose" aria-label="${escapeHtml(t.qaClose)}" title="${escapeHtml(t.qaClose)}" data-i18n-title="qaClose" data-i18n-aria="qaClose">&times;</button>
				</div>
				<div class="set-row" id="setModeRow">
					<span class="set-label" data-i18n="modeLabel">${escapeHtml(t.modeLabel)}</span>
					<div class="seg" id="modeGroup" role="radiogroup" aria-label="${escapeHtml(t.modeLabel)}" data-i18n-aria="modeLabel" aria-describedby="modeHint">
						<button type="button" role="radio" data-mode-set="followUp" aria-checked="${msgFollowUp ? "true" : "false"}" tabindex="${msgFollowUp ? "0" : "-1"}" class="${msgFollowUp ? "active" : ""}" title="${escapeHtml(t.modeHintFollowUp)}" data-i18n-title="modeHintFollowUp" data-i18n="modeFollowUp">${escapeHtml(t.modeFollowUp)}</button>
						<button type="button" role="radio" data-mode-set="steer" aria-checked="${msgFollowUp ? "false" : "true"}" tabindex="${msgFollowUp ? "-1" : "0"}" class="${msgFollowUp ? "" : "active"}" title="${escapeHtml(t.modeHintSteer)}" data-i18n-title="modeHintSteer" data-i18n="modeSteer">${escapeHtml(t.modeSteer)}</button>
					</div>
				</div>
				<div class="set-hint" id="modeHint">${escapeHtml(msgFollowUp ? t.modeHintFollowUp : t.modeHintSteer)}</div>
				<div class="set-row">
					<span class="set-label" data-i18n="groupTheme">${escapeHtml(t.groupTheme)}</span>
					<div class="seg" role="group" aria-label="${escapeHtml(t.groupTheme)}" data-i18n-aria="groupTheme">
						<button type="button" data-theme-set="system" title="${escapeHtml(t.themeSystem)}" aria-label="${escapeHtml(t.themeSystem)}" data-i18n-title="themeSystem" data-i18n-aria="themeSystem">${icon("system")}</button>
						<button type="button" data-theme-set="light" title="${escapeHtml(t.themeLight)}" aria-label="${escapeHtml(t.themeLight)}" data-i18n-title="themeLight" data-i18n-aria="themeLight">${icon("sun")}</button>
						<button type="button" data-theme-set="dark" title="${escapeHtml(t.themeDark)}" aria-label="${escapeHtml(t.themeDark)}" data-i18n-title="themeDark" data-i18n-aria="themeDark">${icon("moon")}</button>
					</div>
				</div>
				<div class="set-row">
					<span class="set-label" data-i18n="groupBg">${escapeHtml(t.groupBg)}</span>
					<div class="seg" role="group" aria-label="${escapeHtml(t.groupBg)}" data-i18n-aria="groupBg">
						<button type="button" class="bg-swatch" data-bg-set="white" style="--dot:#ffffff" title="${escapeHtml(t.bgWhite)}" aria-label="${escapeHtml(t.bgWhite)}" data-i18n-title="bgWhite" data-i18n-aria="bgWhite"></button>
						<button type="button" class="bg-swatch" data-bg-set="dim" style="--dot:#f4f2ed" title="${escapeHtml(t.bgDim)}" aria-label="${escapeHtml(t.bgDim)}" data-i18n-title="bgDim" data-i18n-aria="bgDim"></button>
						<button type="button" class="bg-swatch" data-bg-set="wood" style="--dot:#f4ead8" title="${escapeHtml(t.bgWood)}" aria-label="${escapeHtml(t.bgWood)}" data-i18n-title="bgWood" data-i18n-aria="bgWood"></button>
						<button type="button" class="bg-swatch" data-bg-set="cyan" style="--dot:#e3edec" title="${escapeHtml(t.bgCyan)}" aria-label="${escapeHtml(t.bgCyan)}" data-i18n-title="bgCyan" data-i18n-aria="bgCyan"></button>
					</div>
				</div>
				<div class="set-row">
					<span class="set-label" data-i18n="groupFont">${escapeHtml(t.groupFont)}</span>
					<div class="seg" role="group" aria-label="${escapeHtml(t.groupFont)}" data-i18n-aria="groupFont">
						<button type="button" id="fontMinus" title="${escapeHtml(t.fontMinusLabel)}" aria-label="${escapeHtml(t.fontMinusLabel)}" data-i18n-title="fontMinusLabel" data-i18n-aria="fontMinusLabel">A&minus;</button>
						<span id="fontValue">100%</span>
						<button type="button" id="fontPlus" title="${escapeHtml(t.fontPlusLabel)}" aria-label="${escapeHtml(t.fontPlusLabel)}" data-i18n-title="fontPlusLabel" data-i18n-aria="fontPlusLabel">A+</button>
					</div>
				</div>
				<div class="set-row">
					<span class="set-label" data-i18n="groupLine">${escapeHtml(t.groupLine)}</span>
					<div class="seg" role="group" aria-label="${escapeHtml(t.groupLine)}" data-i18n-aria="groupLine">
						<button type="button" id="lineHeightMinus" title="${escapeHtml(t.lineMinusLabel)}" aria-label="${escapeHtml(t.lineMinusLabel)}" data-i18n-title="lineMinusLabel" data-i18n-aria="lineMinusLabel">&minus;</button>
						<span id="lineHeightValue">1.75</span>
						<button type="button" id="lineHeightPlus" title="${escapeHtml(t.linePlusLabel)}" aria-label="${escapeHtml(t.linePlusLabel)}" data-i18n-title="linePlusLabel" data-i18n-aria="linePlusLabel">+</button>
					</div>
				</div>
				<div class="set-row" id="setLangRow">
					<span class="set-label" data-i18n="groupLang">${escapeHtml(t.groupLang)}</span>
					<div class="seg" id="langSeg" role="group" aria-label="${escapeHtml(t.groupLang)}" data-i18n-aria="groupLang">
						<button type="button" data-lang-set="en" title="${escapeHtml(t.langEn)}" aria-label="${escapeHtml(t.langEn)}" data-i18n-title="langEn" data-i18n-aria="langEn">${escapeHtml(t.langEn)}</button>
						<button type="button" data-lang-set="zh" title="${escapeHtml(t.langZh)}" aria-label="${escapeHtml(t.langZh)}" data-i18n-title="langZh" data-i18n-aria="langZh">${escapeHtml(t.langZh)}</button>
					</div>
				</div>
				<div class="settings-version" id="settingsVersion"${version ? "" : " hidden"}>${escapeHtml(version ?? "")}</div>
			</div>
		</div>
	</div>
</header>

<div class="layout" id="layout">
	<div class="qa-rail" id="qaRail" aria-label="${escapeHtml(t.qaRailLabel)}" data-i18n-aria="qaRailLabel"></div>
	<main class="article">
		<div class="content" id="content">
${bodyHtml}
		</div>
		<footer class="doc-foot">
			<span>pi &middot; md-preview</span>
			<span>&middot;</span>
			<span data-i18n="footerNote">${escapeHtml(t.footerNote)}</span>
		</footer>
	</main>
	<aside class="toc" id="toc">
		<div class="toc-title" data-i18n="tocTitle">${escapeHtml(t.tocTitle)}</div>
		<nav id="tocNav"></nav>
	</aside>
	${chatUrl ? `<section class="chat" id="chat" aria-label="${escapeHtml(t.chatTitle)}" data-i18n-aria="chatTitle">
		<div class="chat-head"><span class="chat-title" data-i18n="chatTitle">${escapeHtml(t.chatTitle)}</span></div>
		<div class="chat-input" id="chatInput">
			<textarea id="chatText" rows="3" maxlength="2000" placeholder="${escapeHtml(t.chatPlaceholder)}" aria-describedby="chatHint" data-i18n-placeholder="chatPlaceholder"></textarea>
			<button type="button" id="chatSend" class="primary" data-i18n="chatSend">${escapeHtml(t.chatSend)}</button>
			<div class="chat-hint" id="chatHint" data-i18n="chatHint">${escapeHtml(t.chatHint)}</div>
		</div>
		<div class="chat-list" id="chatList" role="log" aria-live="polite" aria-label="${escapeHtml(t.chatLogLabel)}" data-i18n-aria="chatLogLabel">
			<div class="chat-empty" id="chatEmpty"><span class="chat-empty-icon" aria-hidden="true">${icon("chat")}</span><span data-i18n="chatEmpty">${escapeHtml(t.chatEmpty)}</span></div>
		</div>
	</section>` : ""}
</div>

<div class="qa-sel-bar" id="qaSelBar" role="toolbar" hidden>
	<button type="button" class="qa-sel-btn" id="qaSelBtn" aria-label="${escapeHtml(t.selAskAria)}" data-i18n="qaSelBtn" data-i18n-aria="selAskAria">${escapeHtml(t.qaSelBtn)}</button>
	<button type="button" class="qa-sel-btn rev" id="revSelBtn" aria-label="${escapeHtml(t.selRevAria)}" data-i18n="selRevBtn" data-i18n-aria="selRevAria">${escapeHtml(t.selRevBtn)}</button>
</div>
<div class="qa-panel" id="askPanel" hidden>
	<div class="qa-panel-title" id="qaPanelTitle" data-i18n="panelTitleAsk">${escapeHtml(t.panelTitleAsk)}</div>
	<div class="qa-panel-quote" id="qaPanelQuote"></div>
	<textarea id="qaPanelInput" rows="3" placeholder="${escapeHtml(t.qaPanelPlaceholder)}" data-i18n-placeholder="qaPanelPlaceholder"></textarea>
	<div class="qa-panel-actions">
		<button type="button" id="qaPanelStash" data-i18n="panelStash">${escapeHtml(t.panelStash)}</button>
		<button type="button" id="qaPanelSend" class="primary" data-i18n="qaSend">${escapeHtml(t.qaSend)}</button>
		<button type="button" id="qaPanelCancel" data-i18n="qaCancel">${escapeHtml(t.qaCancel)}</button>
	</div>
</div>

<button class="to-top" id="toTop" type="button" aria-label="${escapeHtml(t.toTop)}" title="${escapeHtml(t.toTop)}" data-i18n-title="toTop" data-i18n-aria="toTop">${icon("up")}</button>
<div class="toast" id="toast" role="status"></div>
<div class="rev-toast" id="revToast" role="status" aria-live="polite" hidden></div>
<div class="sr-only" id="srLive" role="status" aria-live="polite"></div>

<div class="qa-modal" id="qaModal">
	<div class="qa-modal-card" role="dialog" aria-modal="true" aria-labelledby="qaModalTitle">
		<div class="qa-modal-head">
			<div class="qa-modal-heading">
				<span class="qa-modal-title" id="qaModalTitle" data-i18n="qaFullTitle">${escapeHtml(t.qaFullTitle)}</span>
				<span class="qa-modal-note" data-i18n="qaReadHint">${escapeHtml(t.qaReadHint)}</span>
			</div>
			<button type="button" class="qa-modal-close" id="qaModalClose" aria-label="${escapeHtml(t.qaClose)}" title="${escapeHtml(t.qaClose)}" data-i18n-title="qaClose" data-i18n-aria="qaClose">&times;</button>
		</div>
		<div class="qa-modal-quote" id="qaModalQuote"></div>
		<div class="qa-modal-body" id="qaModalBody"></div>
	</div>
</div>

<div class="media-modal" id="mediaModal">
	<div class="media-modal-card" role="dialog" aria-modal="true" aria-labelledby="mediaModalTitle">
		<div class="media-modal-head">
			<span class="media-modal-title" id="mediaModalTitle"></span>
			<div class="media-modal-tools">
				<button type="button" class="media-modal-tool" id="mediaZoomOut" data-i18n-title="mediaZoomOut" data-i18n-aria="mediaZoomOut" title="${escapeHtml(t.mediaZoomOut)}" aria-label="${escapeHtml(t.mediaZoomOut)}">&#8722;</button>
				<button type="button" class="media-modal-tool media-modal-zoom-val" id="mediaZoomReset" data-i18n-title="mediaZoomReset" data-i18n-aria="mediaZoomReset" title="${escapeHtml(t.mediaZoomReset)}" aria-label="${escapeHtml(t.mediaZoomReset)}">100%</button>
				<button type="button" class="media-modal-tool" id="mediaZoomIn" data-i18n-title="mediaZoomIn" data-i18n-aria="mediaZoomIn" title="${escapeHtml(t.mediaZoomIn)}" aria-label="${escapeHtml(t.mediaZoomIn)}">+</button>
				<button type="button" class="media-modal-dl" id="mediaDlPrimary" data-i18n-title="mediaDownloadSvg" data-i18n-aria="mediaDownloadSvg" title="${escapeHtml(t.mediaDownloadSvg)}" aria-label="${escapeHtml(t.mediaDownloadSvg)}">${icon("download")}<span data-i18n="mediaDownloadSvg">${escapeHtml(t.mediaDownloadSvg)}</span></button>
				<button type="button" class="media-modal-dl" id="mediaDlPng" data-i18n-title="mediaDownloadPng" data-i18n-aria="mediaDownloadPng" title="${escapeHtml(t.mediaDownloadPng)}" aria-label="${escapeHtml(t.mediaDownloadPng)}" hidden>${icon("download")}<span data-i18n="mediaDownloadPng">${escapeHtml(t.mediaDownloadPng)}</span></button>
			</div>
			<button type="button" class="media-modal-close" id="mediaModalClose" aria-label="${escapeHtml(t.qaClose)}" title="${escapeHtml(t.qaClose)}" data-i18n-title="qaClose" data-i18n-aria="qaClose">&times;</button>
		</div>
		<div class="media-modal-stage" id="mediaModalStage">
			<div class="media-modal-canvas" id="mediaModalCanvas"></div>
		</div>
	</div>
</div>

<script>window.__MDP__ = ${docState};</script>
<script>${PAGE_JS}</script>
</body>
</html>`;
}

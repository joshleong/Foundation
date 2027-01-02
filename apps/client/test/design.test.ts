/**
 * The design contract's ratchet (DESIGN.md §2, §9): components are drawn on
 * tokens only. Raw colours — hex, rgb(), rgba(), hsl() — belong in
 * packages/ui/src/tokens.css, where the tokens are made; anywhere else in the
 * client each one must be listed below with its reason, and the list may only
 * shrink. Component CSS also never transitions `background`/`color`: the night
 * engine animates every token for 1.4 s and a per-element transition lags it.
 *
 * Not scanned: tokens.css (packages/ui, outside the client), the sign-in's wind
 * (login/asciiWind2.js, Details' original), src-tauri and tests (outside src).
 * Mask gradients are exempt: a mask reads only alpha, never a colour.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../src", import.meta.url));
const TOKENS = fileURLToPath(new URL("../../../packages/ui/src/tokens.css", import.meta.url));
const SKIP = new Set(["login/asciiWind2.js"]);

/**
 * Raw colours that stay, each with its reason. CSS entries name the rule's
 * selector and the property; script entries name a piece of the line. An entry
 * that no longer matches anything fails the test: take it out (the ratchet).
 */
const ALLOWED: Array<{ file: string; selector?: string; prop?: string; text?: string; why: string }> = [
  { file: "App.css", selector: ".link-chip.drive .link-ico", prop: "color", why: "Google Drive's own brand green on its glyph, not a state colour" },
  { file: "shell/shell.css", selector: ".search-tile-name", prop: "background", why: "dark scrim over a photo thumbnail: the photo doesn't change with night, so neither does its scrim" },
  { file: "shell/shell.css", selector: ".search-tile-name", prop: "color", why: "white caption on that fixed dark scrim" },
  { file: "shell/shell.css", selector: ".orb-sun", prop: "background", why: "the night orb's sun is artwork, the same in any room" },
  { file: "shell/shell.css", selector: ".orb-sun", prop: "box-shadow", why: "the sun's glow (artwork)" },
  { file: "shell/shell.css", selector: ".orb-moon", prop: "background", why: "the night orb's moon is artwork" },
  { file: "shell/shell.css", selector: ".orb-moon", prop: "box-shadow", why: "the moon's crescent shade (artwork)" },
  { file: "shell/shell.css", selector: ".live-frame iframe", prop: "background", why: "an embedded web page's canvas is white by the web's default, whatever our room" },
  { file: "cad/model.ts", text: "new THREE.Color(\"#c9cdd3\")", why: "three.js material default for a model with no colour; WebGL can't read a CSS token" },
  { file: "components/MapView.tsx", text: "\"background-color\": \"#e9e5dd\"", why: "MapLibre paint under the OSM tiles; MapLibre can't read a CSS token" },
  { file: "lib/huddle.ts", text: "|| \"#325bb4\"", why: "the dev fake camera's fallback when a token can't be read (day --color-pulse)" },
  { file: "login/Login.tsx", text: "#000 ${leave.radius}px", why: "the sign-in's dissolve is a mask: only alpha counts" },
];

/** every raw colour left in the client; may only go down */
const CEILING = 12;

const HEX = /(?<!url\()(?<![\w&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
const FN = /(?<![\w-])(?:rgba?|hsla?)\(/g;

interface Hit {
  file: string;
  line: number;
  selector?: string;
  prop?: string;
  text: string;
}

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));

const files = walk(SRC)
  .map((f) => relative(SRC, f).split(sep).join("/"))
  .filter((f) => /\.(css|tsx?|jsx?)$/.test(f) && !/\.test\./.test(f) && !SKIP.has(f));
const css = files.filter((f) => f.endsWith(".css"));
const scripts = files.filter((f) => !f.endsWith(".css"));

/** blank out comments, keeping every newline so line numbers hold */
const blank = (m: string) => m.replace(/[^\n]/g, " ");
const stripCss = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, blank);
const stripScript = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|\s)\/\/.*$/gm, (m, pre: string) => pre + blank(m.slice(pre.length)));

const colours = (s: string) => [...s.matchAll(HEX), ...s.matchAll(FN)].map((m) => ({ at: m.index!, text: m[0] }));

/** each declaration in a stylesheet, with the selector of the rule it sits in */
function declarations(src: string) {
  const out: Array<{ selector: string; prop: string; value: string; at: number }> = [];
  const stack: string[] = [];
  let start = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") {
      stack.push(src.slice(start, i).trim().replace(/\s+/g, " "));
      start = i + 1;
    } else if (ch === ";" || ch === "}") {
      const body = src.slice(start, i);
      const colon = body.indexOf(":");
      const sel = stack[stack.length - 1];
      if (colon > 0 && sel !== undefined && !sel.startsWith("@")) {
        const lead = body.length - body.trimStart().length;
        out.push({ selector: sel, prop: body.slice(0, colon).trim(), value: body.slice(colon + 1), at: start + lead });
      }
      if (ch === "}") stack.pop();
      start = i + 1;
    }
  }
  return out;
}

const lineOf = (src: string, at: number) => src.slice(0, at).split("\n").length;

function scan(): { hits: Hit[]; transitions: string[] } {
  const hits: Hit[] = [];
  const transitions: string[] = [];
  for (const file of css) {
    const src = stripCss(readFileSync(join(SRC, file), "utf8").replace(/\r\n/g, "\n"));
    for (const d of declarations(src)) {
      const valueAt = src.indexOf(d.value, d.at);
      if (!/mask/.test(d.prop))
        for (const c of colours(d.value)) hits.push({ file, line: lineOf(src, valueAt + c.at), selector: d.selector, prop: d.prop, text: c.text });
      if (d.prop === "transition" || d.prop === "transition-property") {
        const named = d.value
          .split(/,(?![^(]*\))/)
          .flatMap((item) => item.trim().split(/\s+/))
          .filter((w) => /^(background|background-color|color|all)$/.test(w));
        if (named.length) transitions.push(`${file}:${lineOf(src, d.at)} ${d.selector} { transition: …${named.join(", ")}… }`);
      }
    }
  }
  for (const file of scripts) {
    const raw = readFileSync(join(SRC, file), "utf8").replace(/\r\n/g, "\n");
    const src = stripScript(raw);
    const lines = raw.split("\n");
    for (const c of colours(src)) {
      const line = lineOf(src, c.at);
      hits.push({ file, line, text: lines[line - 1].trim() });
    }
  }
  return { hits, transitions };
}

const allowedBy = (h: Hit) =>
  ALLOWED.find((a) => a.file === h.file && (a.text !== undefined ? h.text.includes(a.text) : a.selector === h.selector && a.prop === h.prop));

const { hits, transitions } = scan();

test("components use tokens: every raw colour left is listed with its reason", () => {
  const unlisted = hits.filter((h) => !allowedBy(h)).map((h) => `${h.file}:${h.line} ${h.selector ? `${h.selector} { ${h.prop}: ${h.text}… }` : h.text}`);
  assert.deepEqual(unlisted, [], "raw colours in components — mix a token instead (color-mix(in srgb, var(--color-…) N%, transparent)) or a --shadow-* token");
});

test("raw colours only go down (the ceiling)", () => {
  assert.ok(hits.length <= CEILING, `${hits.length} raw colours, ceiling ${CEILING}`);
  if (hits.length < CEILING) console.log(`# ${hits.length} raw colours left: lower CEILING in design.test.ts to ${hits.length}`);
});

test("the allowlist has no stale entries", () => {
  const stale = ALLOWED.filter((a) => !hits.some((h) => allowedBy(h) === a)).map((a) => `${a.file} ${a.selector ?? a.text}${a.prop ? ` ${a.prop}` : ""}`);
  assert.deepEqual(stale, [], "these raw colours are gone: take them off the list");
});

test("component CSS never transitions background or color (they lag the night fade)", () => {
  assert.deepEqual(transitions, []);
});

/**
 * No card is accented by a stripe on its left edge (2026-12-14, Josh: "Don't ever use the accented cards with the color
 * at the left side, if it needs to be highlighted, make the full card the accent color and use a contrasting color like
 * white if its a deep color. Keep this as a serious design rule."). A left border thicker than a hairline, or a box
 * shadow pushed in from the left, is refused; a thing that must stand out takes the accent whole, its words in
 * --color-on-fill. What draws a line that is not a card's edge stays, each named with why.
 */
const EDGE_LINES: Array<{ file: string; selector: string; why: string }> = [
  { file: "timeline/timeline.css", selector: ".tl-playhead", why: "the timeline's playhead: a line through time, not a card" },
  { file: "panels/review.css", selector: ".review-playhead", why: "a film's playhead: a line through time, not a card" },
  { file: "App.css", selector: ".flow-edge", why: "a dashed wire between flow nodes, not a card" },
  { file: "App.css", selector: ".rich-kind-label.is-quote", why: "a quote's mark in the style picker: the typographic quote bar" },
  { file: "App.css", selector: ".note-rendered blockquote", why: "a quoted passage in a note's words: the typographic quote bar" },
  { file: "shell/shell.css", selector: ".s-steps", why: "the thread running down a list of steps, not a card's edge" },
  { file: "timeline/timeline.css", selector: ".tl-marker", why: "a dashed mark standing at a moment on the timeline, not a card" },
];
function edgeStripes(): string[] {
  const out: string[] = [];
  for (const file of css) {
    const src = stripCss(readFileSync(join(SRC, file), "utf8").replace(/\r\n/g, "\n"));
    for (const d of declarations(src)) {
      const v = d.value.trim();
      const border = /^border-left(-width)?$/.test(d.prop) && /(^|\s)(1\.[5-9]|[2-9]|\d{2})(\.\d+)?px\b/.test(v) && !/^\S+\s+\S+\s+transparent$/.test(v);
      const shadow = d.prop === "box-shadow" && /(^|,)\s*inset\s+(0?\.\d*[1-9]|[1-9][\d.]*)px\s+0(px)?\s+0(px)?\s/.test(v);
      if (!border && !shadow) continue;
      if (EDGE_LINES.some((e) => e.file === file && d.selector.split(",").some((s) => s.trim().startsWith(e.selector)))) continue;
      out.push(`${file}:${lineOf(src, d.at)} ${d.selector} { ${d.prop}: ${v.slice(0, 60)} }`);
    }
  }
  return out;
}

test("no card wears a stripe on its left edge: what stands out takes the accent whole", () => {
  assert.deepEqual(edgeStripes(), [], "a left-edge accent: fill the whole card in the accent (words in --color-on-fill), or drop it");
});

/**
 * No :has() watches what a card's pill writes on its card (CardChrome.tsx, `data-tools-*`). Chromium answers such a
 * write by restyling the whole subtree of every ancestor a :has() may touch, and the next pill's measure pays for it:
 * one specimen's margin made a design chapter's 25 pills freeze its grid for 2.7 s (2026-12-31).
 */
function pillWatchers(): string[] {
  const out: string[] = [];
  for (const file of css) {
    const src = stripCss(readFileSync(join(SRC, file), "utf8"));
    for (const m of src.matchAll(/:has\(/g)) {
      let end = m.index! + m[0].length;
      for (let depth = 1; depth && end < src.length; end++) depth += src[end] === "(" ? 1 : src[end] === ")" ? -1 : 0;
      if (src.slice(m.index!, end).includes("[data-tools-")) out.push(`${file}:${lineOf(src, m.index!)}`);
    }
  }
  return out;
}

test("no :has() watches the attributes a card's pill writes (each write would restyle every ancestor)", () => {
  assert.deepEqual(pillWatchers(), [], "style the card that carries the attribute, or what is inside it");
});

/**
 * Every var() names a property that exists (2026-12-22, the plan's `token-names-resolve`). A misspelt name is silent:
 * with no fallback the text wears its parent's face, and with one it wears the fallback in every theme, for good. A
 * name counts once a stylesheet declares it or a script sets it (a quoted "--name"). A name a script finishes
 * (`var(--viz-${i})`) needs at least one property that starts that way.
 */
function unresolvedNames(): string[] {
  const read = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
  const sheets = [...css.map((f) => ({ file: f, src: stripCss(read(join(SRC, f))) })), { file: "tokens.css", src: stripCss(read(TOKENS)) }];
  const code = scripts.map((f) => ({ file: f, src: stripScript(read(join(SRC, f))) }));
  const known = new Set<string>();
  for (const { src } of sheets) for (const d of src.matchAll(/(?<![\w-])(--[\w-]+)\s*:/g)) known.add(d[1]!);
  for (const { src } of code) for (const d of src.matchAll(/["'`](--[\w-]+)["'`]/g)) known.add(d[1]!);
  const names = [...known];
  const out: string[] = [];
  for (const { file, src } of [...sheets, ...code])
    for (const m of src.matchAll(/var\(\s*(--[\w-]+)(\$\{)?/g))
      if (m[2] ? !names.some((n) => n.startsWith(m[1]!)) : !known.has(m[1]!)) out.push(`${file}:${lineOf(src, m.index!)} ${m[1]}`);
  return out;
}

test("every var() names a token or a property something sets", () => {
  assert.deepEqual(unresolvedNames(), [], "no such property: use a token from packages/ui/src/tokens.css, or declare it");
});

const RETIRED_ALIASES = new Set([
  "--paper", "--paper-raised", "--carrier", "--carrier-grab", "--face-line",
  "--ink", "--ink-soft", "--ink-faint", "--line", "--line-strong",
  "--accent", "--select", "--select-soft", "--pulse", "--danger",
  "--shadow-card", "--shadow-card-lift", "--font", "--mono",
]);

test("retired legacy token aliases stay gone (plan #374)", () => {
  const read = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
  const found: string[] = [];
  for (const file of [...css, ...scripts]) {
    const src = file.endsWith(".css") ? stripCss(read(join(SRC, file))) : stripScript(read(join(SRC, file)));
    for (const m of src.matchAll(/var\(\s*(--[\w-]+)/g)) {
      if (RETIRED_ALIASES.has(m[1]!)) found.push(`${file}:${lineOf(src, m.index!)} read ${m[1]}`);
    }
    if (file.endsWith(".css")) {
      for (const m of src.matchAll(/(?<![\w-])(--[\w-]+)\s*:/g)) {
        if (RETIRED_ALIASES.has(m[1]!)) found.push(`${file}:${lineOf(src, m.index!)} write ${m[1]}`);
      }
    }
  }
  const tokensSrc = stripCss(read(TOKENS));
  for (const m of tokensSrc.matchAll(/(?<![\w-])(--[\w-]+)\s*:/g)) {
    if (RETIRED_ALIASES.has(m[1]!)) found.push(`tokens.css:${lineOf(tokensSrc, m.index!)} write ${m[1]}`);
  }
  assert.deepEqual(found, [], "use canonical --color-*/--font-*/--shadow-* tokens instead of retired aliases");
});

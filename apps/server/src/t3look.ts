/**
 * T3's page dressed as Foundation (2026-12-09, Josh: "T3 really needs to be styled to foundation depending on whether
 * it is showing up on the Today page or during the Grid view … bring the fonts and design of T3 in foundation").
 *
 * T3 0.1 keeps its look in its page's own storage: a theme of ~60 colour roles (`t3code:themes:v1`), which theme is
 * chosen, and light or dark. Foundation frames T3 through its door (t3frame.ts), which puts one line at the top of
 * each of T3's pages and answers `/foundation/*` with these files:
 *
 *  - `t3-look.js` runs in T3's page before T3's own boot script. It reads the look Foundation hands it (the frame's
 *    `name`, then `postMessage` from the frame's parent only) and writes it as T3's own custom theme, chosen, so T3
 *    draws every surface from it; and, when asked, folds T3's thread sidebar once (Foundation's side menu is already
 *    listing the threads). It writes only T3's theme keys; it reads nothing of T3's and sends nothing anywhere.
 *  - `t3-look.css`: Foundation's type (Hanken Grotesk, Cascadia Code) and its radii, as T3's own CSS variables.
 *
 * T3's program, its folder and its CSS are never written: opened outside the door, it is T3's page as it ships.
 */

import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

/** the line put at the top of T3's `<head>`: the script first (before T3 reads its theme), then the type */
export const T3_LOOK_MARK = "<!-- foundation-t3-look -->";
const LINE = `${T3_LOOK_MARK}<script src="/foundation/t3-look.js"></script><link rel="stylesheet" href="/foundation/t3-look.css" />`;

/** the frame's `name` starts with this, then the look as JSON (apps/client/src/t3/look.ts writes it) */
export const T3_LOOK_NAME = "foundation-t3:";

/**
 * Runs in T3's page. Kept plain ES2019 and self-contained: it is a file T3 serves, not part of Foundation's bundle.
 * The look: { appearance: "light" | "dark", colors: { role: "#rrggbb" }, place?: "today" | "grid", side?: "folded" | "open" }.
 */
export const T3_LOOK_JS = `/* Foundation's look for T3's page (apps/server/src/t3look.ts). */
(function () {
  var NAME = ${JSON.stringify(T3_LOOK_NAME)};
  var THEMES = "t3code:themes:v1", THEME = "t3code:theme", MODE = "t3code:theme-appearance-mode", FOLLOW = "t3code:theme-follow-system";
  var ID = "foundation";
  function clean(colors) {
    var out = {};
    if (!colors || typeof colors !== "object") return out;
    Object.keys(colors).forEach(function (k) {
      var v = colors[k];
      if (/^[a-zA-Z]{1,40}$/.test(k) && typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v)) out[k] = v;
    });
    return out;
  }
  // T3 reads its theme again on a storage event (as from another tab), which a page doesn't get for its own writes
  function notify(key) {
    try { window.dispatchEvent(new StorageEvent("storage", { key: key, newValue: localStorage.getItem(key), storageArea: localStorage })); } catch (e) {}
    try { window.dispatchEvent(new CustomEvent("t3code:local_storage_change", { detail: { key: key } })); } catch (e) {}
  }
  var last = "";
  function apply(look, live) {
    if (!look || (look.appearance !== "light" && look.appearance !== "dark")) return;
    var colors = clean(look.colors);
    if (!Object.keys(colors).length) return;
    var key = look.appearance + JSON.stringify(colors);
    var root = document.documentElement;
    root.setAttribute("data-foundation-place", look.place === "today" ? "today" : "grid");
    if (key === last) return;
    last = key;
    try {
      var list = [];
      try {
        var had = JSON.parse(localStorage.getItem(THEMES) || "[]");
        if (Array.isArray(had)) list = had.filter(function (t) { return t && t.id !== ID; });
      } catch (e) {}
      list.push({ id: ID, label: "Foundation", appearance: look.appearance, colors: colors });
      localStorage.setItem(THEMES, JSON.stringify(list));
      localStorage.setItem(THEME, ID);
      localStorage.setItem(MODE, look.appearance);
      localStorage.setItem(FOLLOW, "false");
    } catch (e) { return; }
    if (live) [THEMES, THEME, MODE, FOLLOW].forEach(notify);
  }
  function side(want) {
    if (want !== "folded" && want !== "open") return;
    var tries = 0;
    var t = setInterval(function () {
      var w = document.querySelector('[data-slot="sidebar-wrapper"]');
      var btn = w && w.querySelector('[data-sidebar="trigger"]');
      if (btn) {
        clearInterval(t);
        var open = w.getAttribute("data-sidebar-state") === "expanded";
        if (open !== (want === "open")) btn.click();
      } else if (++tries > 150) clearInterval(t);
    }, 100);
  }
  function read(s) {
    if (typeof s !== "string" || s.indexOf(NAME) !== 0) return null;
    try { return JSON.parse(s.slice(NAME.length)); } catch (e) { return null; }
  }
  var first = read(window.name);
  if (first) {
    apply(first, false);
    if (first.side) {
      var go = function () { side(first.side); };
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
    }
  }
  window.addEventListener("message", function (e) {
    if (e.source !== window.parent || window.parent === window) return;
    var d = e.data;
    if (!d || d.type !== "foundation-t3-look") return;
    if (d.look) apply(d.look, true);
    if (d.side) side(d.side);
  });
})();
`;

/** Foundation's type and radii over T3's: its own CSS variables, so T3's layout is untouched */
export const T3_LOOK_CSS = `/* Foundation's type for T3's page (apps/server/src/t3look.ts). */
@font-face {
  font-family: "Hanken Grotesk Variable";
  src: url("/foundation/hanken-grotesk.woff2") format("woff2-variations"), url("/foundation/hanken-grotesk.woff2") format("woff2");
  font-weight: 100 900;
  font-style: normal;
  font-display: swap;
}
html:root {
  --font-sans: "Hanken Grotesk Variable", "Hanken Grotesk", system-ui, -apple-system, "Segoe UI", sans-serif !important;
  --font-mono: "Cascadia Code", "SF Mono", ui-monospace, Menlo, Consolas, monospace !important;
  --radius: 6px;
}
html[data-foundation-place] body {
  -webkit-font-smoothing: antialiased;
  font-feature-settings: "ss01", "cv11";
}
`;

/** Hanken Grotesk's variable font, from the package Foundation's own tokens import (packages/ui) */
function hankenFont(): string | null {
  const name = "@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2";
  try {
    return createRequire(import.meta.url).resolve(name);
  } catch {
    // the package's exports may not list its files: walk up to a node_modules that has it
    let dir = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
    for (let i = 0; i < 8; i++) {
      const p = join(dir, "node_modules", name);
      if (existsSync(p)) return p;
      const up = dirname(dir);
      if (up === dir) break;
      dir = up;
    }
    return null;
  }
}

/** `index.html` with the line at the top of its `<head>`, once (null: there's no `<head>` to put it in) */
export function dressedIndex(html: string): string | null {
  if (html.includes(T3_LOOK_MARK)) return html;
  const at = html.search(/<head[^>]*>/i);
  if (at < 0) return null;
  const end = html.indexOf(">", at) + 1;
  return `${html.slice(0, end)}\n    ${LINE}${html.slice(end)}`;
}

/** the look's files, by the path the door answers them on (null: not one of them) */
export function lookAsset(path: string): { type: string; body: string | Buffer } | null {
  if (path === "/foundation/t3-look.js") return { type: "text/javascript; charset=utf-8", body: T3_LOOK_JS };
  if (path === "/foundation/t3-look.css") return { type: "text/css; charset=utf-8", body: T3_LOOK_CSS };
  if (path === "/foundation/hanken-grotesk.woff2") {
    font ??= (() => {
      const f = hankenFont();
      return f ? readFileSync(f) : Buffer.alloc(0);
    })();
    return font.length ? { type: "font/woff2", body: font } : null;
  }
  return null;
}
let font: Buffer | undefined;

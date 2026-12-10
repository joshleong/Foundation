/**
 * T3's page dressed as Foundation (t3look.ts):
 *  - the line goes at the top of <head>, before T3's own boot script, once (dressing again changes nothing);
 *  - the script reads only the frame's name and its parent's messages, and writes only T3's theme keys;
 *  - the door answers only the look's own files under /foundation; a page with no <head> is left as it is.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { T3_LOOK_JS, T3_LOOK_MARK, dressedIndex, lookAsset } from "../src/t3look.ts";

const T3_PAGE = `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <script>/* T3's boot */</script>\n  </head>\n  <body><div id="root"></div></body>\n</html>\n`;

test("the line goes first in <head>, before T3's boot script, and only once", () => {
  const html = dressedIndex(T3_PAGE)!;
  assert.ok(html.indexOf(T3_LOOK_MARK) > html.indexOf("<head>"));
  assert.ok(html.indexOf("/foundation/t3-look.js") < html.indexOf("T3's boot"));
  assert.equal(dressedIndex(html), html);
  assert.equal(html.split(T3_LOOK_MARK).length, 2);
  assert.equal(html.replace(/\n    <!-- foundation-t3-look -->[^\n]*/, ""), T3_PAGE);
});

test("a page with no <head> is left as it is", () => {
  assert.equal(dressedIndex("<html><body></body></html>"), null);
});

test("the door answers the look's files and nothing else under /foundation", () => {
  assert.equal(lookAsset("/foundation/t3-look.js")?.type, "text/javascript; charset=utf-8");
  assert.equal(lookAsset("/foundation/t3-look.css")?.type, "text/css; charset=utf-8");
  assert.equal(lookAsset("/foundation/hanken-grotesk.woff2")?.type, "font/woff2");
  for (const p of ["/foundation/../index.html", "/foundation/", "/index.html", "/foundation/t3-look.js/x"]) assert.equal(lookAsset(p), null, p);
});

test("the script takes the look only from the frame's name and its parent, and writes only T3's theme keys", () => {
  assert.match(T3_LOOK_JS, /e\.source !== window\.parent/);
  // (and T3's own event for a change in the same page, so T3 reads the theme again)
  const keys = [...T3_LOOK_JS.matchAll(/"(t3code:[^"]+)"/g)].map((m) => m[1]).filter((k) => k !== "t3code:local_storage_change").sort();
  assert.deepEqual(keys, ["t3code:theme", "t3code:theme-appearance-mode", "t3code:theme-follow-system", "t3code:themes:v1"]);
  // nothing leaves the page: no requests, no storage read beyond its own theme list
  for (const word of ["fetch(", "XMLHttpRequest", "sendBeacon", "WebSocket", "document.cookie", "postMessage("]) assert.ok(!T3_LOOK_JS.includes(word), word);
  // only #rrggbb colours under plain role names are kept
  assert.match(T3_LOOK_JS, /\^#\[0-9a-fA-F\]\{6\}\$/);
});

test("the script makes the look T3's chosen theme", () => {
  const store = new Map<string, string>();
  const events: string[] = [];
  const root = { attrs: {} as Record<string, string>, setAttribute(k: string, v: string) { this.attrs[k] = v; } };
  const look = { appearance: "dark", place: "today", colors: { canvas: "#14110c", text: "#ffffff", bogus: "url(x)", "bad key": "#000000" } };
  const win: Record<string, unknown> = {
    name: `foundation-t3:${JSON.stringify(look)}`,
    addEventListener() {},
    dispatchEvent(e: { type: string }) { events.push(e.type); },
  };
  win.parent = win;
  const fn = new Function("window", "document", "localStorage", "CustomEvent", T3_LOOK_JS);
  fn(win, { documentElement: root, readyState: "complete", querySelector: () => null, addEventListener() {} }, { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) }, class { constructor(public type: string) {} });
  assert.equal(store.get("t3code:theme"), "foundation");
  assert.equal(store.get("t3code:theme-appearance-mode"), "dark");
  const themes = JSON.parse(store.get("t3code:themes:v1")!);
  assert.deepEqual(themes, [{ id: "foundation", label: "Foundation", appearance: "dark", colors: { canvas: "#14110c", text: "#ffffff" } }]);
  assert.equal(root.attrs["data-foundation-place"], "today");
});

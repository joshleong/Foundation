/** DESIGN §8. Count literal declarations, not computed ranks such as a stack's
 * index or the order of cards a person assigned in a free section. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ui = fileURLToPath(new URL("../../../packages/ui/src/", import.meta.url));
const client = fileURLToPath(new URL("../src/", import.meta.url));
const tokens = join(ui, "tokens.css");
const layers = new Map<string, number>();
const references = new Set<string>();
const literals = { css: [] as number[], script: [] as number[] };

for (const root of [ui, client]) {
  for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
    if (!/\.(css|[jt]sx?)$/.test(file)) continue;
    const path = join(root, file);
    const css = file.endsWith(".css");
    let source = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    if (!css) source = source.replace(/(^|\s)\/\/.*$/gm, "$1");
    for (const [, value] of source.matchAll(/\b(?:z-index|zIndex)["']?\s*[:=]\s*["']?([+-]?\d+)["']?\s*(?:!important\s*)?(?=[,;}])/g)) {
      literals[css ? "css" : "script"].push(Number(value));
    }
    for (const [, key] of source.matchAll(/var\(\s*(--z-[\w-]+)/g)) references.add(key);
    if (css) {
      for (const [, key, value] of source.matchAll(/(--z-[\w-]+)\s*:\s*([^;}]+)/g)) {
        assert.equal(path, tokens, key + " belongs in tokens.css, found in " + relative(root, path));
        assert.ok(!layers.has(key), key + " is defined twice");
        assert.match(value.trim(), /^-?\d+$/, key + " must be an integer");
        layers.set(key, Number(value));
      }
    }
  }
}

test("raw z-index counts only go down", () => {
  const counts = { css: literals.css.length, script: literals.script.length, distinct: new Set([...literals.css, ...literals.script]).size };
  const ceilings = { css: 211, script: 4, distinct: 37 };
  for (const key of ["css", "script", "distinct"] as const) {
    assert.ok(counts[key] <= ceilings[key], key + " has " + counts[key] + " raw layers. Use a --z-* token in tokens.css.");
    if (counts[key] < ceilings[key]) console.log("# Lower the " + key + " ceiling in layers.test.ts to " + counts[key]);
  }
});

test("every named layer is defined and used", () => {
  assert.deepEqual(references, new Set(layers.keys()));
});

test("controls sit above their backing surfaces in each stacking context", () => {
  const order = (...roles: string[]) => {
    const values = roles.map((role) => layers.get("--z-" + role)!);
    for (let i = 1; i < values.length; i++) {
      assert.ok(values[i] > values[i - 1], roles[i] + " should sit above " + roles[i - 1]);
    }
  };
  order("card-header", "card-edge", "card-grip", "card-tools", "card-menu");
  order("free-active", "free-drag", "section-mode");
  order("wire-lifted", "port-lifted", "peer-cursors", "crew-cursors");
  order("hud", "crew-guide", "page", "pane", "top-bar", "search-pop", "repo-drawer", "presentation", "command", "toast");
  order("phone-council", "sheet-scrim", "sheet-pane", "top-bar");
  order("menu-shade", "menu", "menu-detail", "login", "update", "window-controls");
  order("port-card", "text-effects", "tooltip", "skip-link");
});

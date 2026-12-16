/**
 * The council as glass (2026-12-15, Josh: "aware of other UI around it … collapsed into an icon by default … glass
 * morphism … more transparent for the backs … right above the heads of the agent avatars"; then "just having a profile
 * image and their name, and … a small light icon that cycles"). The keep-clear rule, the light's turns, and the
 * stylesheet's promises: quiet glass on every surface, no held fade around it, a tag centred over its head.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clearOf, lightFacets } from "../src/characters/councilClear.ts";

const room = { left: 300, top: 44, right: 1400, bottom: 900 };

test("a head inside the open paper and off the bar stays where it is", () => {
  assert.deepEqual(clearOf({ left: 500, top: 200, right: 640, bottom: 240 }, room, []), { dx: 0, dy: 0 });
});

test("under the top bar it steps down to just under it; past a side pane it steps back onto the paper", () => {
  assert.deepEqual(clearOf({ left: 500, top: 20, right: 640, bottom: 60 }, room, []), { dx: 0, dy: 32 });
  assert.deepEqual(clearOf({ left: 1350, top: 200, right: 1450, bottom: 240 }, room, []), { dx: -58, dy: 0 });
  assert.deepEqual(clearOf({ left: 250, top: 200, right: 350, bottom: 240 }, room, []), { dx: 58, dy: 0 });
});

test("over one of the bottom bar's pills it rises off it, never down under the window's foot", () => {
  const pill = { left: 600, top: 840, right: 900, bottom: 880 };
  assert.deepEqual(clearOf({ left: 700, top: 820, right: 800, bottom: 860 }, room, [pill]), { dx: 0, dy: -28 });
  // beside the pill, nothing to clear
  assert.deepEqual(clearOf({ left: 920, top: 820, right: 1000, bottom: 860 }, room, [pill]), { dx: 0, dy: 0 });
});

test("the light turns through its model, where it runs and its state; one that can't be reached stays on its plug", () => {
  assert.deepEqual(lightFacets({ where: "cloud" }), ["source", "where", "state"]);
  assert.deepEqual(lightFacets({}), ["source", "state"]);
  assert.deepEqual(lightFacets({ where: "local", offline: true }), ["state"]);
});

const css = readFileSync(new URL("../src/characters/council.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");
/** every block the selector heads, joined (a selector can head more than one, alone or last in a group) */
const rule = (sel: string) => {
  const blocks: string[] = [];
  for (let i = css.indexOf(`\n${sel} {`); i >= 0; i = css.indexOf(`\n${sel} {`, i + 1)) blocks.push(css.slice(i, css.indexOf("\n}", i)));
  assert.ok(blocks.length, `${sel} is in council.css`);
  return blocks.join("\n");
};

test("every council surface is quiet glass on tokens: the tag, the lines, the box, its line, the bubbles", () => {
  for (const sel of [".council-bar", ".council-bar-say .council-say", ".council-tools-say .council-say", ".council-tools", ".council-about", ".thought-face", ".thought-history"]) {
    const r = rule(sel);
    assert.match(r, /background: var\(--glass-fill-quiet\)/, `${sel} has the quiet glass fill`);
    assert.match(r, /backdrop-filter: var\(--glass-blur\)/, `${sel} blurs what's behind it`);
  }
  const tokens = readFileSync(new URL("../../../packages/ui/src/tokens.css", import.meta.url), "utf8");
  assert.equal((tokens.match(/--glass-fill-quiet:/g) ?? []).length, 2, "declared at the root and mixed again where the paper changes");
});

test("nothing around the glass holds a fade: an entrance fills backwards, so the blur reaches the grid once it lands", () => {
  for (const sel of [".council-head", ".council-bar-say", ".council-tools-say", ".thought"]) assert.doesNotMatch(rule(sel), /animation: [^;]* both;/, `${sel} holds no fade`);
});

test("on its own, a tag stands centred right over its head", () => {
  const r = rule(".council-head.is-centred");
  assert.match(r, /left: 50%/);
  assert.match(r, /width: 0/);
  assert.match(r, /justify-content: center/);
});

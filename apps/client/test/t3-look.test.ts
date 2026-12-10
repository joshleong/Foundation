/**
 * Foundation's look for T3's page (src/t3/look.ts): every role T3 draws from, as #rrggbb; on a grid by day the paper
 * and its ink, light; over Today the room's translucent floor laid over its shade, dark with white ink.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { LOOK_TOKENS, lookName, luminance, over, parseColor, t3Palette, type LookToken, type Rgba } from "../src/t3/look";

// the roles T3 0.1's themePalette names (its `si` list): a theme that leaves one out gets T3's default for it
const T3_ROLES = "canvas chrome toolbar toolbarForeground toolbarBorder toolbarControl toolbarControlForeground toolbarControlHover surface surfaceRaised surfaceOverlay text textMuted border input focus accent accentForeground secondary secondaryForeground muted mutedForeground placeholder secondaryLabel iconMuted error errorForeground errorSurface warning warningForeground warningSurface update updateForeground updateSurface accentSurface accentSurfaceForeground messageSurface messageForeground messageAction messageActionForeground messageActionHover codeBackground codeForeground searchMatchBackground searchMatchForeground searchMatchActiveBackground searchMatchActiveForeground sidebar sidebarForeground sidebarMutedForeground sidebarControlSurface sidebarRowHover sidebarRowActive sidebarRowSelected sidebarBorder terminalBackground terminalForeground terminalCursor terminalSelection terminalScrollbar terminalScrollbarHover".split(" ");

const day: Record<LookToken, Rgba> = Object.fromEntries(LOOK_TOKENS.map((k) => [k, [128, 128, 128, 1] as Rgba])) as Record<LookToken, Rgba>;
Object.assign(day, {
  "--color-void": [246, 243, 236, 1],
  "--color-raise": [255, 255, 255, 1],
  "--color-frost": [20, 20, 22, 1],
  "--color-line": [0, 0, 0, 0.1],
  "--color-pulse": [47, 92, 214, 1],
  "--color-room-shade": [20, 17, 12, 1],
});
// the room: the floor's tokens are white at a few percent, its void clear
const room: Record<LookToken, Rgba> = { ...day, "--color-void": [0, 0, 0, 0], "--color-raise": [255, 255, 255, 0.16], "--color-panel": [255, 255, 255, 0.14], "--color-frost": [255, 255, 255, 1], "--color-mist": [255, 255, 255, 0.84], "--color-line": [255, 255, 255, 0.24], "--color-pulse": [255, 255, 255, 1] };

test("every role T3 draws from, as #rrggbb", () => {
  for (const place of ["grid", "today"] as const) {
    const { colors } = t3Palette(place === "grid" ? day : room, place);
    assert.deepEqual(Object.keys(colors).sort(), [...T3_ROLES].sort());
    for (const [k, v] of Object.entries(colors)) assert.match(v, /^#[0-9a-f]{6}$/, k);
  }
});

test("on a grid by day: the paper, its ink and the one blue, light", () => {
  const l = t3Palette(day, "grid");
  assert.equal(l.appearance, "light");
  assert.equal(l.colors.canvas, "#f6f3ec");
  assert.equal(l.colors.surface, "#ffffff");
  assert.equal(l.colors.text, "#141416");
  assert.equal(l.colors.accent, "#2f5cd6");
});

test("over Today: the room's floor over its shade, dark, white ink, a blue that can hold white words", () => {
  const l = t3Palette(room, "today");
  assert.equal(l.appearance, "dark");
  assert.equal(l.colors.canvas, "#14110c");
  assert.equal(l.colors.text, "#ffffff");
  assert.ok(luminance(parseColor(l.colors.surface)!) > luminance(parseColor(l.colors.canvas)!), "a card is a step over the canvas");
  assert.notEqual(l.colors.accent, "#ffffff");
  assert.equal(l.colors.accentForeground, "#ffffff");
});

test("computed colours read in each form a browser answers", () => {
  assert.deepEqual(parseColor("rgb(1, 2, 3)"), [1, 2, 3, 1]);
  assert.deepEqual(parseColor("rgba(255, 255, 255, 0.24)"), [255, 255, 255, 0.24]);
  assert.deepEqual(parseColor("rgb(255 255 255 / 24%)"), [255, 255, 255, 0.24]);
  const c = parseColor("color(srgb 1 0.5 0 / 0.5)")!;
  assert.deepEqual([Math.round(c[0]), Math.round(c[1]), c[2], c[3]], [255, 128, 0, 0.5]);
  assert.deepEqual(parseColor("#fff"), [255, 255, 255, 1]);
  assert.equal(parseColor("var(--x)"), null);
  assert.deepEqual(over([255, 255, 255, 0.5], [0, 0, 0, 1]), [127.5, 127.5, 127.5, 1]);
});

test("the frame's name carries the look, and the side menu's fold", () => {
  const n = lookName({ ...t3Palette(day, "grid"), side: "folded" });
  assert.ok(n.startsWith("foundation-t3:"));
  assert.equal(JSON.parse(n.slice("foundation-t3:".length)).side, "folded");
});

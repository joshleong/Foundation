/** Settings' addresses (lib/place.ts): every tab opens, a page a row opens knows its tab, and an old link lands somewhere. */
import { test } from "node:test";
import assert from "node:assert/strict";

(globalThis as { window?: unknown }).window ??= { location: { hash: "", search: "" } };
const { SETTINGS_PAGES, SETTINGS_TABS, NOTIFY_TAB, placeOf } = await import("../src/lib/place.ts");
const tab = (hash: string) => {
  const p = placeOf(hash, "");
  assert.equal(p.kind, "settings");
  return p.kind === "settings" ? p.tab : null;
};

test("each tab is at its own address, and the plan and the design language aren't among them", () => {
  for (const t of SETTINGS_TABS) assert.equal(tab(`#/settings/${t}`), t);
  assert.deepEqual([...SETTINGS_TABS], ["general", "notifications", "agents", "avatars", "services", "places", "people", "releases"]);
  for (const old of ["plan", "design", "nothing"]) assert.equal(tab(`#/settings/${old}`), "general");
  assert.equal(tab("#/settings"), "general");
});

test("the JetKVM steps and the renderer are pages under a tab", () => {
  for (const [page, parent] of Object.entries(SETTINGS_PAGES)) {
    assert.equal(tab(`#/settings/${page}`), page);
    assert.ok(SETTINGS_TABS.includes(parent), `${page} goes back to a tab`);
  }
  assert.deepEqual(Object.keys(SETTINGS_PAGES), ["remote", "renderer"]);
  assert.ok(SETTINGS_TABS.includes(NOTIFY_TAB));
});

test("a release keeps its address", () => {
  const p = placeOf("#/settings/releases/0.3.0", "");
  assert.ok(p.kind === "settings" && p.tab === "releases" && p.rest === "0.3.0");
});

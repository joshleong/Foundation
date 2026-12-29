/**
 * A person's list preferences (prefs.ts `LIST_PREFS`): `chat.pinned`, the ChatForm conversations they keep
 * in the side menu, in their order. Each person their own; an ordered list of at most 100 short distinct
 * ids; anything else is refused and what was there stays. The word preferences read as before.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-test-"));

const { upsertUser } = await import("../src/auth.ts");
const { listPrefsOf, mapPrefsOf, prefsOf, setPref } = await import("../src/prefs.ts");
const { run } = await import("../src/db.ts");

const ada = upsertUser("ada@formindustries.com", "Ada Lovelace");
const kai = upsertUser("kai@formindustries.com", "Kai");

test("chat.pinned: empty until set, then the person's own order, each person their own", () => {
  assert.deepEqual(listPrefsOf(ada.id), { "chat.pinned": [], "menu.kinds-folded": [], "menu.pinned": [], "menu.sort": [] });
  setPref(ada.id, "chat.pinned", ["ch_general", "ch_design"]);
  assert.deepEqual(listPrefsOf(ada.id)["chat.pinned"], ["ch_general", "ch_design"]);
  setPref(ada.id, "chat.pinned", ["ch_design", "ch_general"]);
  assert.deepEqual(listPrefsOf(ada.id)["chat.pinned"], ["ch_design", "ch_general"]);
  assert.deepEqual(listPrefsOf(kai.id)["chat.pinned"], []);
  // repeats are kept once, first place wins
  setPref(kai.id, "chat.pinned", ["a", "b", "a"]);
  assert.deepEqual(listPrefsOf(kai.id)["chat.pinned"], ["a", "b"]);
  // emptied
  setPref(kai.id, "chat.pinned", []);
  assert.deepEqual(listPrefsOf(kai.id)["chat.pinned"], []);
});

test("chat.pinned: only a list of at most 100 short ids; a refused value leaves what was there", () => {
  const was = listPrefsOf(ada.id)["chat.pinned"];
  assert.throws(() => setPref(ada.id, "chat.pinned", "ch_general"), /list of ids/);
  assert.throws(() => setPref(ada.id, "chat.pinned", { 0: "ch_general" }), /list of ids/);
  assert.throws(() => setPref(ada.id, "chat.pinned", [1, 2]), /list of ids/);
  assert.throws(() => setPref(ada.id, "chat.pinned", [""]), /list of ids/);
  assert.throws(() => setPref(ada.id, "chat.pinned", ["x".repeat(121)]), /list of ids/);
  assert.throws(() => setPref(ada.id, "chat.pinned", ["a\nb"]), /list of ids/);
  assert.throws(() => setPref(ada.id, "chat.pinned", Array.from({ length: 101 }, (_, i) => `c${i}`)), /at most 100/);
  assert.deepEqual(listPrefsOf(ada.id)["chat.pinned"], was);
  setPref(ada.id, "chat.pinned", Array.from({ length: 100 }, (_, i) => `c${i}`));
  assert.equal(listPrefsOf(ada.id)["chat.pinned"].length, 100);
});

test("the word preferences are as they were: a list key doesn't show among them, nor take their values", () => {
  assert.deepEqual(prefsOf(ada.id), { computer_use: "ask", "format.bar": "open", "timeline.size": "lanes" });
  assert.deepEqual(setPref(ada.id, "chat.pinned", ["ch_general"]), { computer_use: "ask", "format.bar": "open", "timeline.size": "lanes" });
  assert.throws(() => setPref(ada.id, "chat.unpinned", []), /no preference called/);
  assert.throws(() => setPref(ada.id, "computer_use", ["never"]), /one of: ask, never/);
});

test("a stored value that no longer reads is an empty list, not an error", () => {
  run("update person_prefs set value = ? where user_id = ? and key = ?", "{not json", ada.id, "chat.pinned");
  assert.deepEqual(listPrefsOf(ada.id)["chat.pinned"], []);
  run("update person_prefs set value = ? where user_id = ? and key = ?", JSON.stringify(["ok", 3, null, "fine"]), ada.id, "chat.pinned");
  assert.deepEqual(listPrefsOf(ada.id)["chat.pinned"], ["ok", "fine"]);
});

// ---------- the side menu's own order and folds (2026-12-15: client lib/gridOrder.ts) ----------

test("menu.grid-order: empty until set, then each person's own lists by name, repeats once", () => {
  assert.deepEqual(mapPrefsOf(ada.id), { "menu.grid-order": {}, "menu.grid-marks": {} });
  setPref(ada.id, "menu.grid-order", { "": ["charlie", "alpha", "charlie"], alpha: ["inner"], "notes:": ["n1"], empty: [] });
  assert.deepEqual(mapPrefsOf(ada.id)["menu.grid-order"], { "": ["charlie", "alpha"], alpha: ["inner"], "notes:": ["n1"] });
  assert.deepEqual(mapPrefsOf(kai.id)["menu.grid-order"], {});
  // it arranges a menu only: the word preferences are untouched
  assert.deepEqual(prefsOf(ada.id), { computer_use: "ask", "format.bar": "open", "timeline.size": "lanes" });
});

test("menu.grid-order: only names to lists of short ids, within bounds; a refused value leaves what was there", () => {
  const was = mapPrefsOf(ada.id)["menu.grid-order"];
  assert.throws(() => setPref(ada.id, "menu.grid-order", ["a"]), /lists of ids by name/);
  assert.throws(() => setPref(ada.id, "menu.grid-order", "a"), /lists of ids by name/);
  assert.throws(() => setPref(ada.id, "menu.grid-order", { "": "a" }), /lists of ids by name/);
  assert.throws(() => setPref(ada.id, "menu.grid-order", { "": [1] }), /each 1–120/);
  assert.throws(() => setPref(ada.id, "menu.grid-order", { "": ["a\nb"] }), /each 1–120/);
  assert.throws(() => setPref(ada.id, "menu.grid-order", { ["x".repeat(121)]: ["a"] }), /each name/);
  assert.throws(() => setPref(ada.id, "menu.grid-order", { "": Array.from({ length: 501 }, (_, i) => `g${i}`) }), /at most 500/);
  assert.throws(() => setPref(ada.id, "menu.grid-order", Object.fromEntries(Array.from({ length: 301 }, (_, i) => [`p${i}`, ["a"]]))), /at most 300 lists/);
  assert.throws(() => setPref(ada.id, "menu.grid-order", Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`p${i}`, Array.from({ length: 500 }, (_, j) => `g${j}`)]))), /3000 ids in all/);
  assert.deepEqual(mapPrefsOf(ada.id)["menu.grid-order"], was);
  // a list named for the prototype is dropped, not followed
  setPref(kai.id, "menu.grid-order", JSON.parse('{"__proto__": ["x"], "": ["y"]}'));
  assert.deepEqual(mapPrefsOf(kai.id)["menu.grid-order"], { "": ["y"] });
  setPref(kai.id, "menu.grid-order", {});
});

test("menu.grid-order: what no longer reads is left out, not an error", () => {
  run("update person_prefs set value = ? where user_id = ? and key = ?", "[oops", ada.id, "menu.grid-order");
  assert.deepEqual(mapPrefsOf(ada.id)["menu.grid-order"], {});
  run("update person_prefs set value = ? where user_id = ? and key = ?", JSON.stringify({ "": ["a", 2, "b"], bad: "x" }), ada.id, "menu.grid-order");
  assert.deepEqual(mapPrefsOf(ada.id)["menu.grid-order"], { "": ["a", "b"] });
});

test("menu.kinds-folded: a short list of kinds, each person their own", () => {
  setPref(kai.id, "menu.kinds-folded", ["deck", "page"]);
  assert.deepEqual(listPrefsOf(kai.id)["menu.kinds-folded"], ["deck", "page"]);
  assert.deepEqual(listPrefsOf(ada.id)["menu.kinds-folded"], []);
  assert.throws(() => setPref(kai.id, "menu.kinds-folded", Array.from({ length: 11 }, (_, i) => `k${i}`)), /at most 10/);
});

test("menu.pinned and menu.grid-marks: each person's own, bounded, and nobody else's menu", () => {
  setPref(ada.id, "menu.pinned", ["roof", "plan", "roof"]);
  assert.deepEqual(listPrefsOf(ada.id)["menu.pinned"], ["roof", "plan"]);
  assert.deepEqual(listPrefsOf(kai.id)["menu.pinned"], []);
  assert.throws(() => setPref(ada.id, "menu.pinned", Array.from({ length: 41 }, (_, i) => `g${i}`)), /at most 40/);
  setPref(ada.id, "menu.grid-marks", { roof: ["sun", "amber"], plan: ["-", "teal"] });
  assert.deepEqual(mapPrefsOf(ada.id)["menu.grid-marks"], { roof: ["sun", "amber"], plan: ["-", "teal"] });
  assert.deepEqual(mapPrefsOf(kai.id)["menu.grid-marks"], {});
  assert.throws(() => setPref(ada.id, "menu.grid-marks", { roof: ["sun", "amber", "extra"] }), /at most 2/);
  assert.deepEqual(mapPrefsOf(ada.id)["menu.grid-marks"], { roof: ["sun", "amber"], plan: ["-", "teal"] });
});

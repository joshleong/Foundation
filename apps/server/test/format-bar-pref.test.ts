/**
 * The formatting row's fold (prefs.ts `format.bar`; client lib/formatBar.ts): folded until a person opens it, then
 * theirs alone, on every device; only "folded" or "open", and a refused value leaves what was there.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-test-"));

const { upsertUser } = await import("../src/auth.ts");
const { prefsOf, setPref } = await import("../src/prefs.ts");

const ada = upsertUser("ada@formindustries.com", "Ada Lovelace");
const kai = upsertUser("kai@formindustries.com", "Kai");

test("format.bar: folded until opened, each person their own", () => {
  assert.equal(prefsOf(ada.id)["format.bar"], "folded");
  assert.equal(setPref(ada.id, "format.bar", "open")["format.bar"], "open");
  assert.equal(prefsOf(ada.id)["format.bar"], "open");
  assert.equal(prefsOf(kai.id)["format.bar"], "folded");
  setPref(ada.id, "format.bar", "folded");
  assert.equal(prefsOf(ada.id)["format.bar"], "folded");
});

test("format.bar: only folded or open; anything else is refused and what was there stays", () => {
  setPref(kai.id, "format.bar", "open");
  assert.throws(() => setPref(kai.id, "format.bar", "wide"), /one of: folded, open/);
  assert.throws(() => setPref(kai.id, "format.bar", true), /one of: folded, open/);
  assert.equal(prefsOf(kai.id)["format.bar"], "open");
});

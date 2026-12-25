import test from "node:test";
import assert from "node:assert/strict";
import { availableFromVmStat, availableMemory } from "../src/hostmem.ts";

const MAC = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                                     4626.
Pages active:                                1538456.
Pages inactive:                              1492477.
Pages speculative:                             44379.
Pages throttled:                                   0.
Pages wired down:                             438771.
Pages purgeable:                                2185.
"Translation faults":                     6757187167.
`;

test("a Mac's available memory is its free, inactive, speculative and purgeable pages, not the free ones alone", () => {
  assert.equal(availableFromVmStat(MAC), (4626 + 1492477 + 44379 + 2185) * 16384);
  // 72 MB free, 24 GB that can be given: a 4 GB machine fits
  assert.ok(availableFromVmStat(MAC)! > 4096 * 1048576 + 512 * 1048576);
});

test("text that isn't vm_stat's gives nothing, and the count falls back", () => {
  assert.equal(availableFromVmStat(""), null);
  assert.equal(availableFromVmStat("Pages free: 12."), null);
  assert.equal(availableFromVmStat("Mach Virtual Memory Statistics: (page size of 4096 bytes)\nPages active: 3.\n"), null);
  assert.ok(availableMemory() > 0);
});

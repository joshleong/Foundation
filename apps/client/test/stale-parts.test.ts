/** A part of the app that is gone after a server update reloads the page once, and never in a loop (lib/staleParts.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { reloadOnMissingPart } from "../src/lib/staleParts.ts";

function page(storage = true) {
  const kept = new Map<string, string>();
  let miss: (e: Event) => void = () => assert.fail("nothing listens");
  const seen = { reloads: 0, held: 0, at: 1_000_000 };
  const sessionStorage = { getItem: (k: string) => { if (!storage) throw new Error("blocked"); return kept.get(k) ?? null; }, setItem: (k: string, v: string) => void kept.set(k, v) };
  const win = { addEventListener: (type: string, fn: (e: Event) => void) => { assert.equal(type, "vite:preloadError"); miss = fn; }, sessionStorage, location: { reload: () => void seen.reloads++ } };
  reloadOnMissingPart(win as unknown as Window, () => seen.at);
  return { seen, miss: () => miss({ preventDefault: () => void seen.held++ } as unknown as Event) };
}

test("a missing part reloads the page once; missing again at once, the fault is left to show; much later it may reload again", () => {
  const p = page();
  p.miss();
  assert.deepEqual([p.seen.reloads, p.seen.held], [1, 1]);
  p.seen.at += 5_000;
  p.miss();
  assert.deepEqual([p.seen.reloads, p.seen.held], [1, 1]);
  p.seen.at += 60_000;
  p.miss();
  assert.equal(p.seen.reloads, 2);
});

test("where the page can remember nothing it never reloads itself", () => {
  const p = page(false);
  p.miss();
  assert.deepEqual([p.seen.reloads, p.seen.held], [0, 0]);
});

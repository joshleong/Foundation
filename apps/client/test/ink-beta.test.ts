/** Foundation Beta draws its small cards as it did (far-detail.css): src/ink takes nothing over there. */
import "./flowform-line";
import { test } from "node:test";
import assert from "node:assert/strict";

test("on the Beta line no card is handed over, watched or measured", async () => {
  const touched: string[] = [];
  const watch = (name: string) => class { constructor() { touched.push(name); } observe() {} unobserve() {} disconnect() {} };
  Object.assign(globalThis, { IntersectionObserver: watch("seen"), MutationObserver: watch("page"), ResizeObserver: watch("size") });
  const { inkSurface, inkWords } = await import("../src/ink/surface");
  const el = new Proxy({}, { get: (_, k) => assert.fail(`${String(k)} was asked of the card`) }) as HTMLElement;
  inkSurface(el)();
  inkWords(el)?.();
  assert.deepEqual(touched, []);
});

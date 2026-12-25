/** The whole way a picked card's data comes and goes (shell/flowChain.ts), and a wired answer drawn as a figure (components/noteReading.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { chainOf } from "../src/shell/flowChain.ts";
import type { DataChannel } from "../src/shell/channelModel.ts";
import { readingOf, readingPx } from "../src/components/noteReading.ts";

const line = (from: string, to: string): DataChannel => ({ id: `${from}-${to}`, from, fromPort: "out", to, toPort: "in", how: "wire" });

test("a picked card's chain runs back to where its data began and on to where it ends, and nowhere else", () => {
  const all = [line("table", "filter"), line("filter", "count"), line("count", "note"), line("filter", "words"), line("table", "chart"), line("other", "aside")];
  const at = chainOf("count", all);
  assert.deepEqual([...at], [["filter-count", 1], ["table-filter", 2], ["count-note", 1]]);
  assert.equal(chainOf("aside", all).size, 1);
  assert.equal(chainOf("nowhere", all).size, 0);
});

test("a ring of lines ends", () => {
  const at = chainOf("a", [line("a", "b"), line("b", "c"), line("c", "a")]);
  assert.equal(at.size, 3);
});

test("one short answer is a reading; words and markdown are a page", () => {
  for (const t of ["2", "104.4 s", "86.2%", "$1,250,000", "-3.5 °C", "OK", " 17\n", "13 units"]) assert.ok(readingOf(t), t);
  for (const t of ["", "S20 CNC machining: 118 s", "# 2", "2\n3", "a plan", "**4**", "2 of 9 stations over"]) assert.equal(readingOf(t), null, t);
});

test("a reading fits its card, from a tile to a wide one", () => {
  for (const t of ["2", "$1,250,000", "13 units"])
    for (const [w, h] of [[176, 80], [272, 176], [900, 600]] as const) {
      const px = readingPx(t, w, h);
      assert.ok(px >= 24 && px <= 72, `${t} ${w}: ${px}`);
      if (px > 24) assert.ok(t.length * 0.6 * px <= w - 39, `${t} in ${w}`);
    }
});

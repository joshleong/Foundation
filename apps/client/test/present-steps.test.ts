/** what presenting stops at (lib/presentSteps.ts, 2026-12-11): a section, then each card in it as read, then the next */
import { test } from "node:test";
import assert from "node:assert/strict";
import { nextStop, readingOrder, type Stop } from "../src/lib/presentSteps";

const box = (id: string, x: number, y: number, w = 100, h = 100) => ({ id, x, y, w, h });

test("cards are read by row, then across, a little out of line or not", () => {
  const order = readingOrder([box("d", 0, 160), box("b", 120, 12), box("a", 0, 20), box("c", 240, 0)]).map((c) => c.id);
  assert.deepEqual(order, ["a", "b", "c", "d"]);
  // a tall card beside two short ones: it is of the first one's row
  assert.deepEqual(readingOrder([box("tall", 120, 0, 100, 220), box("top", 0, 0), box("under", 0, 120)]).map((c) => c.id), ["top", "tall", "under"]);
});

test("going on goes through a section's cards before the next section, and back the same way", () => {
  const cards = [2, 0, 1];
  const walk = (at: Stop, by: 1 | -1, n: number) => {
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      at = nextStop(at, by, cards);
      out.push(`${at.s}:${at.c}`);
    }
    return out;
  };
  assert.deepEqual(walk({ s: 0, c: -1 }, 1, 6), ["0:0", "0:1", "1:-1", "2:-1", "2:0", "0:-1"]);
  assert.deepEqual(walk({ s: 0, c: -1 }, -1, 6), ["2:0", "2:-1", "1:-1", "0:1", "0:0", "0:-1"]);
});

test("a card removed while it was shown goes back to one there is", () => {
  assert.deepEqual(nextStop({ s: 0, c: 5 }, -1, [2]), { s: 0, c: 1 });
  assert.deepEqual(nextStop({ s: 0, c: 0 }, 1, []), { s: 0, c: 0 });
});

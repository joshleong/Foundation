/**
 * What a picked card hangs on, and what hangs on it (2026-12-24): every line that leads to it and every line that leads
 * away, however many cards on, so a number can be followed back to the table it came from. Pure: from the one
 * list of channels (channelModel.ts) to how far away each line is.
 */

import type { DataChannel } from "./channelModel";

/** far enough for any chain a person reads; a grid wired in a ring ends too */
const CHAIN_MAX = 24;

/** line id → its steps from the card, either way: 1 is the card's own line */
export function chainOf(card: string, channels: readonly DataChannel[]): Map<string, number> {
  const lines = new Map<string, number>();
  for (const way of ["from", "to"] as const) {
    const by = new Map<string, DataChannel[]>();
    const here = way === "from" ? "to" : "from";
    for (const c of channels) by.set(c[here], [...(by.get(c[here]) ?? []), c]);
    const seen = new Set([card]);
    let edge = [card];
    for (let step = 1; edge.length && step <= CHAIN_MAX; step++) {
      const next: string[] = [];
      for (const id of edge)
        for (const c of by.get(id) ?? []) {
          if (!lines.has(c.id)) lines.set(c.id, step);
          if (seen.has(c[way])) continue;
          seen.add(c[way]);
          next.push(c[way]);
        }
      edge = next;
    }
  }
  return lines;
}

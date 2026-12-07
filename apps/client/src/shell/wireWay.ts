/**
 * A wire is a route (2026-12-06; DESIGN §5.1 rule 7a). Its colour says what kind of data it carries; its dash says
 * how the data gets onto it, from the card it leaves:
 *
 *   grid   a solid line     made on this grid: a note's words, a table's rows, a logic node, a tool's results
 *   timed  long dashes      it comes on a clock: a timer node's ticks
 *   away   dots             it is read from somewhere else: a connector's system, a machine, an app's page, an agent
 *
 * From Creation's Board (src/board/traffic.ts `routeOf`: local, scheduled, cloud, broadcast). Foundation has no
 * broadcast source, so it draws three. Pure, so it is tested without a DOM (test/wire-way.test.ts).
 */

export type WireWay = "grid" | "timed" | "away";

/** what the card a wire leaves is, as far as its route goes */
export interface WireSource {
  /** a card's kind (`PanelDoc.panel`); a note or a table has none */
  panel?: string;
  logic?: { op?: string } | null;
}

/** card kinds whose values are read from outside the grid (another system, a computer, a page, a model) */
const AWAY = new Set(["connector", "machine", "app", "link", "agent", "slack", "local"]);

/** the route a wire takes, from the card it leaves. A note, a table or a card that is gone is the grid's own. */
export function wayOf(from: WireSource | null | undefined): WireWay {
  if (!from) return "grid";
  if (from.panel === "node") return from.logic?.op === "timer" ? "timed" : "grid";
  return from.panel && AWAY.has(from.panel) ? "away" : "grid";
}

export const WAY_WORDS: Record<WireWay, string> = {
  grid: "made on this grid",
  timed: "comes on a timer",
  away: "read from outside this grid",
};

/**
 * What a person's words ask of a grid, when it is only looking or putting cards in place. The page reads most of them
 * itself (apps/client/src/quick); the rest go to one small model call (apps/server/src/quickAsk.ts). A plan can move,
 * show and arrange. It has no way to say remove, write, send, run or spend.
 */
import type { SectionMode } from "./layout.ts";

export const QUICK_HOWS = ["row", "column", "pack"] as const;
export type QuickHow = (typeof QUICK_HOWS)[number];
export interface QuickMove { ids: string[]; to: string; how: QuickHow }

export type QuickPlan =
  | { do: "fit" | "undo" | "in" | "out" }
  | { do: "go"; kind: "section" | "object"; id: string }
  | { do: "gather"; moves: QuickMove[] }
  | { do: "tidy"; section: string }
  | { do: "mode"; section: string; mode: SectionMode };

/** a card as the asker's page sees it: enough to be chosen by */
export interface QuickAskCard { id: string; name: string; words: string; kind: string; section: string }
export interface QuickAsk {
  request_id: string;
  /** the grid's own Claude API seat, whose key pays */
  seat: string;
  text: string;
  cards: QuickAskCard[];
  sections: Array<{ id: string; name: string }>;
  these: string[];
  here: string | null;
}
/** null: not something this can do, so the grid's agents are asked */
export interface QuickAnswer { plan: QuickPlan | null }

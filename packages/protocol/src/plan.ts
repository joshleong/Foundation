/**
 * The plan (docs/plan.json): Foundation's own kanban, the local copy of the issues on GitHub. The file is its one
 * owner. A kanban card draws it as a board; the Plan grid (2026-12-05) draws every open card as a card of its own
 * (`panel: "plancard"`, `source`: the plan card's id), read live from the server, so the grid never holds a copy of a
 * card's words and a pull from GitHub changes every open grid at once.
 *
 * Feedback on a card is the server's (SQLite `plan_feedback`), never the board's: a person or an agent writes it, the
 * session says who, nothing is deleted, and none of it goes to GitHub (the repo is public).
 */

export type PlanCardKind = "bug" | "plan" | "hookup";

export interface PlanCard {
  id: string;
  title: string;
  kind: PlanCardKind;
  milestone: string;
  area: string;
  status: string;
  body: string;
  issue?: number | null;
  /** moved in the app since the last push to GitHub */
  moved?: { by: string; at: number; from: string } | null;
}

export interface PlanColumn {
  id: string;
  name: string;
  hint: string;
}

export interface Plan {
  about: string;
  repo: string;
  syncedAt: string | null;
  columns: PlanColumn[];
  milestones: Array<{ id: string; name: string; about: string }>;
  cards: PlanCard[];
}

/** the Plan grid: one board, laid out and kept in step with the file by the server (plangrid.ts) */
export const PLAN_GRID = { id: "foundation-plan-grid", name: "Plan" } as const;
/** a column's section on the Plan grid: its id says which column it stands for */
export const planSectionId = (column: string) => `plan-col-${column}`;
export const planColumnOf = (sectionId: string): string | null => (sectionId.startsWith("plan-col-") ? sectionId.slice(9) : null);
/** a plancard whose `source` is this draws its section's column in sum (Done: a count, and the way to the closed issues on GitHub) */
export const PLAN_SUMMARY = "@summary";
/** the column that is folded into one summary card rather than laid card by card */
export const PLAN_FOLDED_COLUMN = "done";

/** one piece of feedback on a plan card: a person's, or an agent's answer */
export interface PlanFeedback {
  id: string;
  card: string;
  /** who wrote it: a person (`by_user`) or an agent (`by_agent`, the name it ran as); the session's to say */
  by_user: string | null;
  by_agent: string | null;
  by_name: string;
  text: string;
  /** a voice note: an archived upload */
  file_id: string | null;
  at: number;
  resolved_at: number | null;
  resolved_by: string | null;
}

/** how long a piece of feedback may be */
export const PLAN_FEEDBACK_MAX = 4000;
/** how much of a card's body read_plan gives when it lists cards (the whole body when one card is named) */
export const PLAN_BODY_CUT = 1200;

/** a picture or video a slice left as its evidence, in `docs/evidence/<date>_<card id>/` */
export interface PlanEvidence {
  folder: string;
  name: string;
  kind: "image" | "video";
}
/** an evidence folder's name, and the files a plan card may show from it */
export const EVIDENCE_FOLDER = /^\d{4}-\d{2}-\d{2}_([a-z0-9]+(?:-[a-z0-9]+)*)$/;
export const EVIDENCE_FILE = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,160}\.(png|jpe?g|webp|gif|webm|mp4)$/i;

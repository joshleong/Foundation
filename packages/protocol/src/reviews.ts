/**
 * A review card (2026-12-06, docs/reviews.md): a review film made by Creation, shared to a grid so the creative team
 * marks each timed note "to fix" or "resolved", and Creation reads the statuses back.
 *
 * The card (a "review" panel) carries what the film is: Creation's review id, its title and round, its length, the
 * film's archived file and its shots. The notes are not on the card: they are the board's `reviews` map, card id →
 * the list of note events, written by the server alone (boards.ts SERVER_MAPS), so nobody's socket can forge a note
 * or a status. The events are Creation's own shape (Creation src/reviews/review.ts NoteEvent), merged by `id` as a
 * union: an event is never edited or removed. A note as it stands is its note event and the latest status event by `on`.
 */

export const REVIEW_STATUSES = ["open", "to_fix", "resolved"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/** who did something: a name to show, and the account id where there is one */
export interface ReviewPerson {
  name: string;
  id: string | null;
}
/** where an event was made: in Creation (and pushed), or on Foundation's card */
export type ReviewVia = "creation" | "foundation";

export type ReviewEvent =
  | {
      kind: "note";
      id: string;
      /** the note's id (an event id and a note id are separate names, as in Creation) */
      note: string;
      /** seconds into the film */
      at: number;
      /** the shot on screen at `at`, by index; null outside any shot (titles, grids) */
      shot: number | null;
      text: string;
      by: ReviewPerson;
      /** ISO time */
      on: string;
      via: ReviewVia;
    }
  | {
      kind: "status";
      id: string;
      note: string;
      status: ReviewStatus;
      by: ReviewPerson;
      on: string;
      via: ReviewVia;
    };

/** one shot of the cut: which app is on screen, from when to when */
export interface ReviewShot {
  index: number;
  start: number;
  end: number;
  app: string;
  label: string;
}

/** what a review card shows: Creation's review, without its notes */
export interface ReviewDoc {
  source: "creation";
  /** Creation's review id: one card per review id per grid */
  reviewId: string;
  title: string;
  /** the round of updates this film reviews, such as "v3" */
  round: string;
  seconds: number;
  fps: number;
  /** the film, an archived upload on this grid (POST /api/files?board=) */
  filmFileId?: string;
  /** or a film elsewhere (an http(s) address); the card plays `filmFileId` when it has one */
  filmSrc?: string;
  shots: ReviewShot[];
  sections?: Array<{ app: string; start: number; end: number }>;
}

/** a note as it stands */
export interface ReviewNote {
  id: string;
  at: number;
  shot: number | null;
  text: string;
  by: ReviewPerson;
  on: string;
  via: ReviewVia;
  status: ReviewStatus;
  /** who set the current status, when, and where; the author when it was never changed */
  statusBy: ReviewPerson;
  statusOn: string;
  statusVia: ReviewVia;
}

export const REVIEW_W = 680;
export const REVIEW_H = 760;

/** the notes as they stand: each note with its latest status, in film order (Creation's foldNotes, the same rule) */
export function foldReviewNotes(events: readonly ReviewEvent[]): ReviewNote[] {
  const notes = new Map<string, ReviewNote>();
  const ordered = [...events].sort((a, b) => a.on.localeCompare(b.on) || a.id.localeCompare(b.id));
  for (const e of ordered) {
    if (e.kind !== "note" || notes.has(e.note)) continue;
    notes.set(e.note, { id: e.note, at: e.at, shot: e.shot, text: e.text, by: e.by, on: e.on, via: e.via, status: "open", statusBy: e.by, statusOn: e.on, statusVia: e.via });
  }
  for (const e of ordered) {
    if (e.kind !== "status") continue;
    const n = notes.get(e.note);
    if (!n) continue;
    n.status = e.status;
    n.statusBy = e.by;
    n.statusOn = e.on;
    n.statusVia = e.via;
  }
  return [...notes.values()].sort((a, b) => a.at - b.at || a.on.localeCompare(b.on));
}

/** two event lists as one: a union by `id`, the first seen of an id kept (an event is never edited) */
export function mergeReviewEvents(had: readonly ReviewEvent[], more: readonly ReviewEvent[]): { events: ReviewEvent[]; added: number } {
  const seen = new Set(had.map((e) => e.id));
  const events = [...had];
  for (const e of more) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    events.push(e);
  }
  return { events, added: events.length - had.length };
}

/** the shot on screen at a time, or null */
export function reviewShotAt(shots: readonly ReviewShot[], at: number): ReviewShot | null {
  return shots.find((s) => at >= s.start && at < s.end) ?? null;
}

export function reviewCounts(notes: readonly ReviewNote[]): Record<ReviewStatus, number> {
  const out = { open: 0, to_fix: 0, resolved: 0 };
  for (const n of notes) out[n.status]++;
  return out;
}

/** 83.4 → "1:23.4" */
export function reviewTimecode(seconds: number): string {
  const s = Math.max(0, seconds);
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
}

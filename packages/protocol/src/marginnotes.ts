/**
 * A margin note that stands open beside its card (2026-12-23, the owner: "more notes from the agents should be on the
 * page and around"), the way a designer pins a comment to a drawing. NoteDoc.about says which card a note is about;
 * `beside` says it stands open there rather than waiting in the card's pill, and `at` the place on the card it points at.
 *
 * Any editor's device, an agent or a kept file can write either, so both are read through the functions here: a side
 * that isn't one is no side, and a place off the card is brought to its edge.
 */

/** where it stands: a side of its card, or "auto", the side with room for it */
export const NOTE_SIDES = ["auto", "right", "left", "above", "below"] as const;
export type NoteSide = (typeof NOTE_SIDES)[number];
/** a place on a card, as shares of its width and height: 0, 0 is its top left and 1, 1 its bottom right */
export interface NotePoint {
  x: number;
  y: number;
}

export const noteSideFrom = (v: unknown): NoteSide | undefined => (NOTE_SIDES as readonly unknown[]).includes(v) ? (v as NoteSide) : undefined;

export function notePointFrom(v: unknown): NotePoint | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const { x, y } = v as Record<string, unknown>;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  const share = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 1000) / 1000;
  return { x: share(x), y: share(y) };
}

/** what read_board says of a margin note: which card it is about, and whether it stands beside it */
export function marginNoteWords(note: { about?: unknown; beside?: unknown; at?: unknown }): string {
  if (typeof note.about !== "string" || !note.about) return "";
  const side = noteSideFrom(note.beside);
  const at = notePointFrom(note.at);
  const where = side ? `, standing open beside it${side === "auto" ? "" : ` (${side})`}` : ", in its pill";
  return ` [about ${note.about.slice(0, 80)}${where}${side && at ? `, pointing at ${at.x}, ${at.y}` : ""}]`;
}

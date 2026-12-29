/**
 * A pile of notes, as plain data (2026-12-27, Josh: "being able to stack notes"). Every note stays a card of its own,
 * with its own shared words: one lying in a pile names the note on top (protocol NoteDoc.under) and its place below it
 * (underAt, the nearest first). The top one is an ordinary card, so everything that reads a card reads a pile.
 *
 * A note is out of sight only while its top one is here, in the same section, and is itself on top. Whatever two people
 * do at once, a note whose top is gone, elsewhere or under another shows again as a card: none can be lost in a pile.
 */
export interface PileNote {
  id: string;
  sectionId: string;
  under?: string;
  underAt?: number;
  about?: string;
  line?: boolean;
}
type Notes<T extends PileNote> = Record<string, T>;

/** the most notes one pile holds */
export const MAX_PILE = 40;

/** the note this one lies under, or null when it lies under none (so it is drawn) */
export function topOf<T extends PileNote>(n: PileNote, notes: Notes<T>): T | null {
  const top = n.under && n.under !== n.id ? notes[n.under] : undefined;
  if (!top || top.sectionId !== n.sectionId) return null;
  return top.under && top.under !== top.id && notes[top.under]?.sectionId === top.sectionId ? null : top;
}

/** what lies under this note, the nearest first */
export function pileUnderNote<T extends PileNote>(topId: string, notes: Notes<T>): T[] {
  return Object.values(notes)
    .filter((n) => n.under === topId && topOf(n, notes)?.id === topId)
    .sort((a, b) => (a.underAt ?? 0) - (b.underAt ?? 0) || (a.id < b.id ? -1 : 1));
}

/** a note that can lie in a pile: not a Text, not a note on another card's margin */
const piles = (n: PileNote) => !n.line && !n.about;

export function canPile<T extends PileNote>(sourceId: string, targetId: string, notes: Notes<T>): boolean {
  const s = notes[sourceId];
  const t = notes[targetId];
  if (!s || !t || sourceId === targetId || s.sectionId !== t.sectionId || !piles(s) || !piles(t) || topOf(t, notes) || topOf(s, notes)) return false;
  return 2 + pileUnderNote(sourceId, notes).length + pileUnderNote(targetId, notes).length <= MAX_PILE;
}

/** the order of a pile, its top first, after a turn: +1 puts the top one at the bottom, -1 brings the bottom one up */
export function turned(order: string[], step: number): string[] {
  if (order.length < 2) return order;
  return step > 0 ? [...order.slice(1), order[0]!] : [order[order.length - 1]!, ...order.slice(0, -1)];
}

/** the pointer is on the middle of a note: let go there it goes on top. Nearer an edge it goes beside, as it always did */
export function onMiddle(p: { x: number; y: number }, box: { x: number; y: number; w: number; h: number }): boolean {
  const fx = (p.x - box.x) / box.w;
  const fy = (p.y - box.y) / box.h;
  return fx >= 0.2 && fx <= 0.8 && fy >= 0.12 && fy <= 0.88;
}

/**
 * Which of the pile's notes is on top, from 0, counted from the one made first. A turn takes the pile round, so the
 * count goes up by one with each and comes back to the first (the index on its button, StackIndex.tsx).
 */
export function placeInPile(order: { id: string; bornAt?: number }[]): number {
  if (order.length < 2) return 0;
  let first = 0;
  order.forEach((n, i) => {
    const f = order[first]!;
    const [a, b] = [n.bornAt ?? 0, f.bornAt ?? 0];
    if (a < b || (a === b && n.id < f.id)) first = i;
  });
  return (order.length - first) % order.length;
}

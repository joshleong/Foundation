/**
 * Where a margin note stands (2026-12-23, the owner: "more notes from the agents should be on the page and around"):
 * open beside the card it is about, in room nothing else is using. Set like the notes round an engineering drawing: a
 * short column of words with no box, and a hairline from its first line to the card's edge, or to the place on the card
 * it points at.
 *
 * - It never covers a card, or another note, and it never moves one in a Grid or a Free section: it takes room that is
 *   free, trying the side asked for first, then the others, narrower before it gives up. With no room on any side it
 *   isn't seated, and waits in its card's pill.
 * - What asks for a place later keeps clear of it (store.ts flowAt: a new card's first free cells). So the oldest
 *   notes are seated first, and nothing already on the page moves when one is left.
 * - A Flow section is the mode that makes room (lib/flowWrap.ts), so there the card and its notes wrap as one block.
 * - Several on one side stand in the order of the places they point at, so their lines don't cross.
 *
 * Its room is worked out from its words, never measured on the page: the same on every screen and in a replay. It is
 * the room its words take at the largest they are drawn (shell/noteScale.ts), so a zoom changes the type and moves
 * nothing.
 *
 * Pure: rectangles and words in, places out. All in content px.
 */
import { notePointFrom, noteSideFrom, type NotePoint, type NoteSide } from "@foundation/protocol";

export type StandSide = Exclude<NoteSide, "auto">;
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** a note that asks to stand beside its card */
export interface Stander {
  id: string;
  card: string;
  text: string;
  side: NoteSide;
  at?: NotePoint;
  bornAt: number;
}
/** where one stands, from its card's top left; `cw` and `ch` are the card's size it was worked out against */
export interface Stand {
  id: string;
  side: StandSide;
  x: number;
  y: number;
  w: number;
  h: number;
  /** the most lines of words it has room for */
  lines: number;
  at?: NotePoint;
  cw: number;
  ch: number;
}

/** the words it shows; the rest is read by opening it */
export const NOTE_WORDS = 40;
/** its type, and how much larger that is drawn as the camera goes out (shell/margin-notes.css, shell/noteScale.ts) */
export const NOTE_TYPE = 15;
export const NOTE_LINE = 21;
export const NOTE_GROW = 1.3;
/** the middle of its first line, from its top: the same at every size it is drawn (margin-notes.css) */
export const NOTE_FIRST = (NOTE_LINE * NOTE_GROW) / 2;
/** who wrote it, under the words: the line and the gap over it */
const NOTE_SIGN = 24;
/** from the card's edge to the words: the leader, and the gap after it. Agents' marks hang off a card's left edge */
export const LEAD = { right: 32, left: 48, above: 28, below: 36 } as const;
/** what stays clear between a note and anything else, and between two of a card's own */
const CLEAR = 12;
const BETWEEN = 20;
/** the widths it is set at, widest first; a few words take the narrow ones */
const WIDTHS = [256, 208, 160, 136] as const;
const SHORT = 56;

/** the words shown: the first NOTE_WORDS, with an ellipsis when there are more */
export function shownWords(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words.length > NOTE_WORDS ? `${words.slice(0, NOTE_WORDS).join(" ").replace(/[,;:.]$/, "")}…` : words.join(" ");
}

/** how many lines the words take at this width, set at their largest (a letter is about 0.45 of the type wide, taken as 0.5) */
export function noteLines(words: string, width: number): number {
  const per = Math.max(4, Math.floor(width / (NOTE_TYPE * NOTE_GROW * 0.5)));
  let lines = 1;
  let at = 0;
  for (const word of words.split(" ")) {
    let n = word.length;
    if (at && at + 1 + n > per) (lines++, (at = 0));
    // a word longer than the line breaks across lines
    while (n > per) (lines++, (n -= per));
    at += (at ? 1 : 0) + n;
  }
  return lines;
}

const sizes = new WeakMap<Stander, Array<{ w: number; h: number; lines: number }>>();
/** the boxes it can be set in, the best first */
function boxesOf(n: Stander) {
  let out = sizes.get(n);
  if (!out) {
    const words = shownWords(n.text);
    out = WIDTHS.filter((w) => words.length > SHORT || w <= 160).map((w) => {
      const lines = noteLines(words, w);
      return { w, h: Math.ceil(lines * NOTE_LINE * NOTE_GROW + NOTE_SIGN * NOTE_GROW), lines };
    });
    sizes.set(n, out);
  }
  return out;
}

interface NoteLike {
  id: string;
  text?: unknown;
  about?: unknown;
  beside?: unknown;
  at?: unknown;
  bornAt?: unknown;
}
const NONE: ReadonlyMap<string, Stander[]> = new Map();
const standers = new WeakMap<object, ReadonlyMap<string, Stander[]>>();
/** every note that asks to stand beside a card, by that card, oldest first (read once for each state of the notes) */
export function standersOf(notes: Record<string, NoteLike> | readonly NoteLike[]): ReadonlyMap<string, Stander[]> {
  const hit = standers.get(notes);
  if (hit) return hit;
  let out: Map<string, Stander[]> | null = null;
  for (const n of Array.isArray(notes) ? (notes as readonly NoteLike[]) : Object.values(notes)) {
    const side = noteSideFrom(n.beside);
    if (!side || typeof n.about !== "string" || typeof n.text !== "string" || !n.text.trim()) continue;
    const s: Stander = { id: n.id, card: n.about, text: n.text, side, at: notePointFrom(n.at), bornAt: typeof n.bornAt === "number" ? n.bornAt : 0 };
    out ??= new Map();
    const list = out.get(s.card);
    if (list) list.push(s);
    else out.set(s.card, [s]);
  }
  if (out) for (const list of out.values()) list.sort(byAge);
  standers.set(notes, out ?? NONE);
  return out ?? NONE;
}
export const byAge = (a: Stander, b: Stander) => a.bornAt - b.bornAt || (a.id < b.id ? -1 : 1);

/** the sides to try, in order: the one asked for; then those nearest the place it points at, or right, below, left, above */
export function sidesFor(n: Pick<Stander, "side" | "at">): StandSide[] {
  const p = n.at;
  const away: Record<StandSide, number> = p ? { right: 1 - p.x, left: p.x + 0.02, below: 1 - p.y + 0.25, above: p.y + 0.27 } : { right: 0, below: 1, left: 2, above: 3 };
  const order = (Object.keys(away) as StandSide[]).sort((a, b) => away[a] - away[b]);
  return n.side === "auto" ? order : [n.side, ...order.filter((s) => s !== n.side)];
}

const hits = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

type Seated = { n: Stander; w: number; h: number; lines: number };
/** how far past the end of the card's edge a note may reach to stand level with its place, where there is room for that */
const PAST = 48;
/** a side's notes, run along the card's edge: each by the place it points at, none over another, none more than `past` the edge's end while they fit it */
function along(side: StandSide, list: Seated[], card: { w: number; h: number }, past: number): Array<Seated & { x: number; y: number }> {
  const upright = side === "left" || side === "right";
  const edge = upright ? card.h : card.w;
  const long = (s: Seated) => (upright ? s.h : s.w);
  // its first line on a level with the place (beside), or its left edge under it (above, below); no place: from the top
  const want = (s: Seated) => (s.n.at ? (upright ? s.n.at.y * card.h - NOTE_FIRST : s.n.at.x * card.w) : 0);
  const row = [...list].sort((a, b) => want(a) - want(b) || byAge(a.n, b.n));
  const at: number[] = [];
  let from = 0;
  row.forEach((s, i) => ((at[i] = Math.max(from, want(s))), (from = at[i] + long(s) + BETWEEN)));
  let to = Math.max(edge + (row.some((s) => s.n.at) ? past : 0), row.reduce((sum, s) => sum + long(s) + BETWEEN, -BETWEEN));
  for (let i = row.length - 1; i >= 0; i--) ((at[i] = Math.max(0, Math.min(at[i], to - long(row[i])))), (to = at[i] - BETWEEN));
  return row.map((s, i) => {
    const a = Math.round(at[i]);
    if (side === "right") return { ...s, x: card.w + LEAD.right, y: a };
    if (side === "left") return { ...s, x: -LEAD.left - s.w, y: a };
    return { ...s, x: a, y: side === "below" ? card.h + LEAD.below : -LEAD.above - s.h };
  });
}

/** a card's notes being seated, one at a time */
class Around {
  readonly sides: Record<StandSide, Seated[]> = { right: [], left: [], above: [], below: [] };
  private readonly past: Record<StandSide, number> = { right: 0, left: 0, above: 0, below: 0 };
  constructor(readonly card: Rect) {}
  stands(): Stand[] {
    const out: Stand[] = [];
    for (const side of Object.keys(this.sides) as StandSide[])
      for (const s of along(side, this.sides[side], this.card, this.past[side])) out.push({ id: s.n.id, side, x: s.x, y: s.y, w: s.w, h: s.h, lines: s.lines, ...(s.n.at ? { at: s.n.at } : {}), cw: this.card.w, ch: this.card.h });
    return out;
  }
  /** seat one on this side at its best width, if `free` says every note of the side then stands clear */
  put(n: Stander, side: StandSide, free: (r: Rect) => boolean): boolean {
    for (const box of boxesOf(n)) {
      const next = [...this.sides[side], { n, ...box }];
      for (const past of n.at ? [PAST, 0] : [this.past[side]]) {
        if (!along(side, next, this.card, past).every((s) => free({ x: this.card.x + s.x, y: this.card.y + s.y, w: s.w, h: s.h }))) continue;
        this.sides[side] = next;
        this.past[side] = past;
        return true;
      }
    }
    return false;
  }
}

/**
 * Seats notes in the free room of a Grid or a Free section, in the order they are given to it. `room`: what the section
 * shows (a note outside it would be cut, or shrink the section's cards to fit). Cards can be added as it goes.
 */
export class Seats {
  private readonly cards = new Map<string, Around>();
  private readonly taken = new Map<string, Rect[]>();
  constructor(private readonly room: Rect) {}
  /** a card stands here, drawn this size (`covers`: the cells it holds, when they are more) */
  card(id: string, r: Rect, covers: Rect = r) {
    this.cards.set(id, new Around(r));
    this.taken.set(id, [r, covers]);
  }
  /** something nobody stands on */
  block(id: string, r: Rect) {
    this.taken.set(id, [r]);
  }
  private readonly notes = new Map<string, Rect[]>();
  private free(card: string, r: Rect): boolean {
    const { room } = this;
    if (r.x < room.x || r.y < room.y || r.x + r.w > room.x + room.w || r.y + r.h > room.y + room.h) return false;
    const wide = { x: r.x - CLEAR, y: r.y - CLEAR, w: r.w + CLEAR * 2, h: r.h + CLEAR * 2 };
    for (const [id, list] of this.taken) if (id !== card && list.some((t) => hits(wide, t))) return false;
    for (const [id, list] of this.notes) if (id !== card && list.some((t) => hits(wide, t))) return false;
    // its own card's other sides: a note above and one beside can meet at the corner
    const own = this.cards.get(card)!;
    return !own.stands().some((s) => hits(r, { x: own.card.x + s.x, y: own.card.y + s.y, w: s.w, h: s.h }) && !this.moving.has(s.id));
  }
  /** the notes of the side being laid out again: they make room for each other (`along`) */
  private moving = new Set<string>();
  /** seat a note, on the first side with room (`only`: that side or nowhere). False: no room, or its card isn't here */
  seat(n: Stander, only?: StandSide): boolean {
    const own = this.cards.get(n.card);
    if (!own) return false;
    for (const side of only ? [only] : sidesFor(n)) {
      this.moving = new Set(own.sides[side].map((s) => s.n.id));
      if (!own.put(n, side, (r) => this.free(n.card, r))) continue;
      this.notes.set(n.card, own.stands().map((s) => ({ x: own.card.x + s.x, y: own.card.y + s.y, w: s.w, h: s.h })));
      return true;
    }
    return false;
  }
  /** where it would stand on that side, if it has room (nothing is seated) */
  could(n: Stander, side: StandSide): Stand | null {
    const own = this.cards.get(n.card);
    const alone = own && new Around(own.card);
    return alone?.put(n, side, (r) => this.free(n.card, r)) ? alone.stands()[0] : null;
  }
  /** every note's rectangle, in content px */
  rects(): Rect[] {
    return [...this.notes.values()].flat();
  }
  stands(): Map<string, Stand[]> {
    const out = new Map<string, Stand[]>();
    for (const id of this.notes.keys()) out.set(id, this.cards.get(id)!.stands());
    return out;
  }
}

/** a card of a Flow section and its notes, as the one block that wraps: how large it is, and where the card is in it */
export interface Block {
  w: number;
  h: number;
  dx: number;
  dy: number;
  stands: Stand[];
}
/** beside it where the room is wide enough for both, else under it (over it, when that was asked for) */
export function flowBlock(card: { w: number; h: number }, notes: readonly Stander[] | undefined, roomW: number): Block {
  if (!notes?.length) return { w: card.w, h: card.h, dx: 0, dy: 0, stands: [] };
  const own = new Around({ x: 0, y: 0, ...card });
  const wide = { left: 0, right: 0 };
  const best = (n: Stander) => boxesOf(n)[0].w;
  for (const n of notes) {
    const side = n.side === "auto" ? sidesFor(n).find((s) => s === "right" || s === "left")! : n.side;
    const across = side === "left" || side === "right";
    const w = across ? LEAD[side] + Math.max(best(n), wide[side] - LEAD[side]) : 0;
    const fits = across && card.w + w + (side === "left" ? wide.right : wide.left) <= roomW;
    if (fits) wide[side as "left" | "right"] = w;
    own.put(n, fits ? side : side === "above" ? "above" : "below", () => true);
  }
  const stands = own.stands();
  const left = Math.min(0, ...stands.map((s) => s.x));
  const top = Math.min(0, ...stands.map((s) => s.y));
  return {
    w: Math.max(card.w, ...stands.map((s) => s.x + s.w)) - left,
    h: Math.max(card.h, ...stands.map((s) => s.y + s.h)) - top,
    dx: 0 - left,
    dy: 0 - top,
    stands,
  };
}

/**
 * The leader, from its card's top left: from beside the words to the card's edge, or on to the place it points at. It
 * leaves the words level (plumb, above and below) and reaches a place off that line by one turn at 45°, as a leader on
 * a drawing does: every note's turns are the same angle, however little it has to turn.
 */
export function leaderOf(s: Stand, card: { w: number; h: number }): Array<[number, number]> {
  const upright = s.side === "left" || s.side === "right";
  const out = s.side === "right" ? card.w : s.side === "below" ? card.h : 0;
  /** along the line out of the words, and across it */
  const start = s.side === "right" ? card.w + LEAD.right - 8 : s.side === "left" ? -LEAD.left + 8 : s.side === "below" ? card.h + LEAD.below - 6 : -LEAD.above + 6;
  // beside: level with the first line. Above and below: plumb from the place onto the words, or from their left edge
  const level = upright ? s.y + NOTE_FIRST : s.at ? Math.max(s.x + 0.5, Math.min(s.x + s.w - 24, s.at.x * card.w)) : s.x + 0.5;
  const at = (a: number, b: number): [number, number] => (upright ? [a, b] : [b, a]);
  if (!s.at) return [at(start, level), at(out, Math.min(level, (upright ? card.h : card.w) - 1))];
  const goal = upright ? s.at.x * card.w : s.at.y * card.h;
  const across = upright ? s.at.y * card.h : s.at.x * card.w;
  const off = Math.abs(across - level);
  if (off < 1) return [at(start, level), at(goal, level)];
  // too near the edge for that turn: it turns just outside the card, as sharply as it must
  const back = Math.sign(start - out);
  const turn = goal + back * off;
  return [at(start, level), at((turn - out) * back > 10 ? out + back * 10 : turn, level), at(goal, across)];
}

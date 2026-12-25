/**
 * Where the data lines of one yard run (a section, or the pair of sections a line joins): which side of its card
 * each leaves and arrives by, the gaps it takes, and the trunk it shares (DESIGN §5.1 rules 5a, 7b and 11).
 *
 * The shape: a `PlanLine` joins two `PlanEnd`s; an end is a card's rect, and for a typed port its fixed place on it.
 * A card with several lines one way gathers them at one point a side, so they make one trunk that ends once; a card
 * with one line lets it slide along the side to run straight. What comes back is the whole road (what lights up)
 * and the part of it that is this line's own (what rests): a trunk is drawn once, by the first line on it.
 *
 * Pure, so the design page and the tests draw the same roads as the grid.
 */

import { Floor, straighten, type Door } from "./gutters";
import { road, type P, type Rect, type Side } from "./wireGeometry";

export interface PlanEnd {
  card: string;
  rect: Rect;
  /** the scale it is drawn at (its section's fit) */
  s?: number;
  /** several lines this way: they gather at one point a side (worked out from the lines when not said) */
  many?: boolean;
  /** a typed port's place: the line leaves or arrives there and nowhere else */
  port?: { side: Side; at: P };
}

export interface PlanLine {
  id: string;
  from: PlanEnd;
  to: PlanEnd;
}

export interface Planned {
  /** the whole road, end to end */
  pts: P[];
  /** the part no earlier line already draws: at rest a trunk is one line, not several on top of each other */
  own: P[];
  /** does `own` begin at the source, and end at the target (else it leaves or joins a trunk there) */
  starts: boolean;
  ends: boolean;
  from: Side;
  to: Side;
}

const HEAD = 26; // a line meets a card's side level with the middle of its header
const INSET = 18; // and keeps this far from its corners
const LEAD = 24;
const TOUCHING = 6; // cards this close are joined across the line between them
const TURN_IN = 28; // a turn inside a section: a short 45° step, drawn round
const KINK = 14; // less than this left straight between two turns is a kink, not a run
const ROUND = 9; // the trunk's own turn is drawn round from this far before its corner
const LANE = 6; // two trunks in one gap
/** a side that doesn't look at the other card is only worth it to save two bends */
const AWAY = 45;
/** and of two sides as good, data leaves right and arrives left */
const HABIT = { out: { right: 0, bottom: 8, top: 8, left: 14 }, in: { left: 0, top: 8, bottom: 8, right: 14 } } as const;

const SIDES: Side[] = ["right", "left", "bottom", "top"];
const flat = (s: Side) => s === "left" || s === "right";
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const mid = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** the run of a side a line may meet, and its usual place on it */
function sill(e: PlanEnd, side: Side, dir: "in" | "out"): { edge: number; lo: number; hi: number; at: number } {
  const { rect: r, s = 1 } = e;
  const [u, len] = flat(side) ? [r.y, r.h] : [r.x, r.w];
  const inset = Math.min(INSET * s, len / 3);
  const edge = side === "left" ? r.x : side === "right" ? r.x + r.w : side === "top" ? r.y : r.y + r.h;
  // on the side the other direction usually has, it stands clear of it
  const unusual = side === (dir === "out" ? "left" : "right") ? INSET * s : 0;
  const at = flat(side) ? u + HEAD * s + unusual : u + len / 2 + (dir === "out" ? inset / 2 : -inset / 2);
  return { edge, lo: u + inset, hi: u + len - inset, at: clamp(at, u + inset, u + len - inset) };
}

/** half the clear room in front of a side, up to a whole lead */
function leadOf(e: PlanEnd, side: Side, cards: Rect[]): number {
  const r = e.rect;
  let room = Infinity;
  for (const c of cards) {
    if (flat(side) ? c.y >= r.y + r.h || c.y + c.h <= r.y : c.x >= r.x + r.w || c.x + c.w <= r.x) continue;
    const gap = side === "right" ? c.x - (r.x + r.w) : side === "left" ? r.x - (c.x + c.w) : side === "bottom" ? c.y - (r.y + r.h) : r.y - (c.y + c.h);
    if (gap > -0.5) room = Math.min(room, gap);
  }
  return Math.max(2, Math.min(LEAD, room / 2));
}

function looksAt(r: Rect, side: Side, o: Rect): boolean {
  return side === "right" ? o.x >= r.x + r.w : side === "left" ? o.x + o.w <= r.x : side === "bottom" ? o.y >= r.y + r.h : o.y + o.h <= r.y;
}

function doorsOf(e: PlanEnd, other: PlanEnd, dir: "in" | "out", many: boolean, otherMany: boolean, cards: Rect[]): Door[] {
  if (e.port) {
    const { side, at } = e.port;
    const v = flat(side) ? at.y : at.x;
    return [{ side, edge: flat(side) ? at.x : at.y, lo: v, hi: v, at: v, lead: leadOf(e, side, cards), cost: 0 }];
  }
  return SIDES.map((side) => {
    const me = sill(e, side, dir);
    const lead = leadOf(e, side, cards);
    const cost = HABIT[dir][side] + (looksAt(e.rect, side, other.rect) ? 0 : AWAY);
    if (many) return { side, edge: me.edge, lo: me.at, hi: me.at, at: me.at, lead, cost };
    // one line: it would rather be level with the other end (its port, its gathering point, the lower of two
    // headers, the middle of what the two cards share), so the road between them is straight
    let want = me.at;
    if (other.port) {
      if (flat(other.port.side) === flat(side)) want = flat(side) ? other.port.at.y : other.port.at.x;
    } else {
      const facing = sill(other, side === "right" ? "left" : side === "left" ? "right" : side === "top" ? "bottom" : "top", dir === "out" ? "in" : "out");
      if (otherMany) want = facing.at;
      else if (flat(side)) want = Math.max(e.rect.y + HEAD * (e.s ?? 1), other.rect.y + HEAD * (other.s ?? 1));
      else {
        const lo = Math.max(me.lo, facing.lo);
        const hi = Math.min(me.hi, facing.hi);
        if (lo <= hi) want = (lo + hi) / 2;
      }
    }
    return { side, edge: me.edge, lo: me.lo, hi: me.hi, at: want >= me.lo && want <= me.hi ? want : me.at, lead, cost };
  });
}

/** cards that touch, or nearly: a short straight link across the line between them */
function touching(a: PlanEnd, b: PlanEnd): { pts: P[]; from: Side; to: Side } | null {
  if (a.port || b.port) return null;
  const gx = Math.max(b.rect.x - (a.rect.x + a.rect.w), a.rect.x - (b.rect.x + b.rect.w));
  const gy = Math.max(b.rect.y - (a.rect.y + a.rect.h), a.rect.y - (b.rect.y + b.rect.h));
  if (Math.max(gx, gy) > TOUCHING || Math.min(gx, gy) > 0) return null;
  const across = gx >= gy;
  const from: Side = across ? (mid(b.rect).x > mid(a.rect).x ? "right" : "left") : mid(b.rect).y > mid(a.rect).y ? "bottom" : "top";
  const to: Side = from === "right" ? "left" : from === "left" ? "right" : from === "bottom" ? "top" : "bottom";
  const p = sill(a, from, "out");
  const q = sill(b, to, "in");
  const lo = Math.max(p.lo, q.lo);
  const hi = Math.min(p.hi, q.hi);
  const v = lo <= hi ? (across ? clamp(Math.max(p.at, q.at), lo, hi) : (lo + hi) / 2) : (Math.max(across ? a.rect.y : a.rect.x, across ? b.rect.y : b.rect.x) + Math.min(across ? a.rect.y + a.rect.h : a.rect.x + a.rect.w, across ? b.rect.y + b.rect.h : b.rect.x + b.rect.w)) / 2;
  return { pts: across ? [{ x: p.edge, y: v }, { x: q.edge, y: v }] : [{ x: v, y: p.edge }, { x: v, y: q.edge }], from, to };
}

/** how far two ways run together from their first point */
function together(a: P[], b: P[]): number {
  if (Math.abs(a[0].x - b[0].x) > 0.5 || Math.abs(a[0].y - b[0].y) > 0.5) return 0;
  let run = 0;
  for (let i = 1; i < a.length && i < b.length; i++) {
    const ax = a[i].x - a[i - 1].x, ay = a[i].y - a[i - 1].y;
    const bx = b[i].x - b[i - 1].x, by = b[i].y - b[i - 1].y;
    const la = Math.abs(ax) + Math.abs(ay), lb = Math.abs(bx) + Math.abs(by);
    if (Math.sign(Math.round(ax)) !== Math.sign(Math.round(bx)) || Math.sign(Math.round(ay)) !== Math.sign(Math.round(by))) break;
    run += Math.min(la, lb);
    if (Math.abs(la - lb) > 0.5) break;
  }
  return run;
}

const lengthOf = (pts: P[]) => pts.slice(1).reduce((n, p, i) => n + Math.abs(p.x - pts[i].x) + Math.abs(p.y - pts[i].y), 0);

/** the piece of an orthogonal way between two distances along it */
function piece(pts: P[], from: number, to: number): P[] {
  const out: P[] = [];
  let at = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const t0 = clamp((from - at) / (len || 1), 0, 1);
    const t1 = clamp((to - at) / (len || 1), 0, 1);
    if (t1 > t0) out.push({ x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 }, { x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 });
    at += len;
  }
  return straighten(out);
}

/**
 * Trunks that aren't kin but took the same gap stand LANE apart in it. Lines that share an end and lie on each other
 * there are one trunk and move together. In a gap too narrow for two lanes they stay on each other.
 */
function spreadLanes(ways: Array<{ line: PlanLine; pts: P[] }>, cards: Rect[]) {
  interface Run { way: number; i: number; lo: number; hi: number }
  const at = new Map<string, Run[]>();
  ways.forEach(({ pts }, way) => {
    for (let i = 1; i < pts.length - 2; i++) {
      const down = Math.abs(pts[i].x - pts[i + 1].x) < 0.01;
      const [u, v] = down ? [pts[i].y, pts[i + 1].y] : [pts[i].x, pts[i + 1].x];
      const key = `${down ? "x" : "y"}${Math.round(down ? pts[i].x : pts[i].y)}`;
      const list = at.get(key) ?? [];
      list.push({ way, i, lo: Math.min(u, v), hi: Math.max(u, v) });
      at.set(key, list);
    }
  });
  const moves: Array<{ way: number; i: number; down: boolean; off: number }> = [];
  for (const [key, runs] of at) {
    if (runs.length < 2) continue;
    const trunks: Run[][] = [];
    for (const r of runs) {
      const kin = trunks.filter((t) => t.some((o) => o.lo < r.hi && r.lo < o.hi && (ways[o.way].line.from.card === ways[r.way].line.from.card || ways[o.way].line.to.card === ways[r.way].line.to.card)));
      const joined = [r, ...kin.flat()];
      for (const k of kin) trunks.splice(trunks.indexOf(k), 1);
      trunks.push(joined);
    }
    if (trunks.length < 2) continue;
    const span = trunks.map((t) => ({ t, lo: Math.min(...t.map((r) => r.lo)), hi: Math.max(...t.map((r) => r.hi)) })).sort((a, b) => a.lo - b.lo || a.hi - b.hi);
    // first free lane, the middle one first
    const lanes: number[] = [];
    for (const s of span) {
      let n = 0;
      while (n < lanes.length && lanes[n] > s.lo) n++;
      lanes[n] = s.hi;
      const off = (n % 2 ? 1 : -1) * Math.ceil(n / 2) * LANE;
      const down = key[0] === "x";
      const beside = (p: P): P => (down ? { x: p.x + off, y: p.y } : { x: p.x, y: p.y + off });
      const fits = () => s.t.every((r) => !cards.some((c) => inside(beside(ways[r.way].pts[r.i]), beside(ways[r.way].pts[r.i + 1]), c)));
      if (off && fits()) for (const r of s.t) moves.push({ way: r.way, i: r.i, down, off });
    }
  }
  for (const m of moves) {
    const p = ways[m.way].pts;
    if (m.down) p[m.i].x = p[m.i + 1].x = p[m.i].x + m.off;
    else p[m.i].y = p[m.i + 1].y = p[m.i].y + m.off;
  }
}

const cornerKey = (pts: P[], i: number) => {
  const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
  return [Math.round(b.x), Math.round(b.y), Math.sign(Math.round(b.x - a.x)), Math.sign(Math.round(b.y - a.y)), Math.sign(Math.round(c.x - b.x)), Math.sign(Math.round(c.y - b.y))].join();
};

/**
 * How much each corner of a way may turn. A run too short for the turns at both its ends is shared between them, and
 * one a few px too long for them is taken up by one of the two, so what is left is a run or nothing.
 */
function turnsOf(pts: P[], most: number): number[] {
  const last = pts.length - 2;
  const run = (i: number) => Math.abs(pts[i + 1].x - pts[i].x) + Math.abs(pts[i + 1].y - pts[i].y);
  // a lead keeps a few px square to its card
  const room = pts.map((_, i) => (i < 1 || i > last ? 0 : Math.max(0, Math.min(i === 1 ? run(0) - 4 : Infinity, i === last ? run(last) - 4 : Infinity))));
  const k = room.map((r) => Math.min(most, r));
  for (let i = 1; i < last; i++) {
    const [a, b, r] = [k[i], k[i + 1], run(i)];
    const left = r - a - b;
    if (left <= 0) {
      k[i] = Math.min(a, Math.max(r / 2, r - b));
      k[i + 1] = Math.min(b, Math.max(r / 2, r - a));
    } else if (left < KINK) {
      const more = Math.min(left, room[i + 1] - b);
      k[i + 1] += more;
      k[i] += Math.min(left - more, room[i] - a, (i > 1 ? run(i - 1) - k[i - 1] : Infinity) - a);
    }
  }
  return k;
}

/** a part that follows its trunk into a turn stops where the turn starts to round, so its tip never shows beside it */
function shorter(pts: P[], start: boolean, end: boolean): P[] {
  const cut = (a: P, b: P): P => {
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    const slant = Math.abs(b.x - a.x) > 0.5 && Math.abs(b.y - a.y) > 0.5;
    return slant && l > 2 * ROUND ? { x: b.x + ((a.x - b.x) * ROUND) / l, y: b.y + ((a.y - b.y) * ROUND) / l } : b;
  };
  const n = pts.length - 1;
  if (n < 2) return pts;
  return pts.map((p, i) => (i === n && end ? cut(pts[n - 1], p) : i === 0 && start ? cut(pts[1], p) : p));
}

export interface Yard {
  lines: PlanLine[];
  /** every card a line must go round, the lines' own among them */
  cards: Rect[];
  /** a section's body: its lines stay in it */
  bounds?: Rect | null;
  /** how long a turn's diagonal may be (between sections it may be long) */
  turn?: number;
}

type Way = { line: PlanLine; pts: P[]; from: Side; to: Side };

/** lines that gather at one card, or part from it: a trunk and its branches, laid together */
function families(lines: PlanLine[]): PlanLine[][] {
  const up = new Map<string, string>();
  const top = (k: string): string => (up.has(k) ? top(up.get(k)!) : k);
  const join = (a: string, b: string) => {
    const [x, y] = [top(a), top(b)];
    if (x !== y) up.set(x, y);
  };
  for (const l of lines) {
    if (!l.from.port) join(`line ${l.id}`, `out ${l.from.card}`);
    if (!l.to.port) join(`line ${l.id}`, `in ${l.to.card}`);
  }
  const out = new Map<string, PlanLine[]>();
  for (const l of lines) {
    const k = top(`line ${l.id}`);
    const f = out.get(k);
    if (f) f.push(l);
    else out.set(k, [l]);
  }
  return [...out.values()];
}

const NEAR = 160; // a card this far outside a family's own cards may still turn a line of it

/** the ways of one family, round the cards near it; a way that meets a card further off is laid again with it */
function layFamily(family: PlanLine[], cards: Rect[], bounds: Rect | null | undefined): Way[] {
  const ends = family.flatMap((l) => [l.from.rect, l.to.rect]);
  const x0 = Math.min(...ends.map((r) => r.x)) - NEAR;
  const x1 = Math.max(...ends.map((r) => r.x + r.w)) + NEAR;
  const y0 = Math.min(...ends.map((r) => r.y)) - NEAR;
  const y1 = Math.max(...ends.map((r) => r.y + r.h)) + NEAR;
  const near = new Set(cards.filter((r) => r.x < x1 && r.x + r.w > x0 && r.y < y1 && r.y + r.h > y0));
  for (;;) {
    const ways = layRound(family, [...near], bounds);
    const met = cards.filter((r) => !near.has(r) && ways.some((w) => w.pts.some((p, i) => i > 0 && inside(w.pts[i - 1], p, r))));
    if (!met.length) return ways;
    for (const r of met) near.add(r);
  }
}

const inside = (a: P, b: P, r: Rect) => Math.max(a.x, b.x) > r.x + 0.5 && Math.min(a.x, b.x) < r.x + r.w - 0.5 && Math.max(a.y, b.y) > r.y + 0.5 && Math.min(a.y, b.y) < r.y + r.h - 0.5;

function layRound(family: PlanLine[], cards: Rect[], bounds: Rect | null | undefined): Way[] {
  const count = (dir: "from" | "to", card: string) => family.reduce((n, l) => n + (l[dir].card === card && !l[dir].port ? 1 : 0), 0);
  const far = (l: PlanLine) => Math.abs(mid(l.from.rect).x - mid(l.to.rect).x) + Math.abs(mid(l.from.rect).y - mid(l.to.rect).y);
  const asks = [...family]
    .sort((a, b) => far(a) - far(b) || (a.id < b.id ? -1 : 1))
    .map((line) => {
      const outs = line.from.many ?? count("from", line.from.card) > 1;
      const ins = line.to.many ?? count("to", line.to.card) > 1;
      return { line, from: doorsOf(line.from, line.to, "out", outs, ins, cards), to: doorsOf(line.to, line.from, "in", ins, outs, cards) };
    });
  const ways: Way[] = [];
  let floor: Floor | null = null;
  for (const { line, from, to } of asks) {
    const near = touching(line.from, line.to);
    if (near) {
      ways.push({ line, ...near });
      continue;
    }
    floor ??= new Floor(cards, asks.flatMap((a) => [...a.from, ...a.to]), bounds);
    // several into one card turn together by where they come from; several out of one, by where they go
    const gather = count("to", line.to.card) > 1;
    const part = count("from", line.from.card) > 1;
    const k = gather === part ? 0.5 : gather ? 0.1 : 0.9;
    const a = mid(line.from.rect);
    const b = mid(line.to.rect);
    const kin = new Set(ways.filter((w) => (!line.from.port && w.line.from.card === line.from.card) || (!line.to.port && w.line.to.card === line.to.card)).map((w) => w.line.id));
    ways.push({ line, ...(floor.findWay(line.id, from, to, { kin, pull: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k } }) ?? straightOver(from, to)) });
  }
  return ways;
}

export function planLines({ lines, cards, bounds, turn = TURN_IN }: Yard): Map<string, Planned> {
  const out = new Map<string, Planned>();
  const ways = families([...lines].sort((a, b) => (a.id < b.id ? -1 : 1))).flatMap((f) => layFamily(f, cards, bounds));
  spreadLanes(ways, cards);
  // lines that turn the same corner the same way turn it alike, so they lie on each other there
  const alike = new Map<string, number>();
  const corners = ways.map((w) => turnsOf(w.pts, turn));
  ways.forEach((w, n) => corners[n].forEach((k, i) => k && alike.set(cornerKey(w.pts, i), Math.min(k, alike.get(cornerKey(w.pts, i)) ?? Infinity))));
  ways.forEach((w, n) => {
    const whole = lengthOf(w.pts);
    const back = [...w.pts].reverse();
    let lead = 0;
    let tail = 0;
    for (const o of ways.slice(0, n)) {
      if (!w.line.from.port && o.line.from.card === w.line.from.card) lead = Math.max(lead, together(w.pts, o.pts));
      if (!w.line.to.port && o.line.to.card === w.line.to.card) tail = Math.max(tail, together(back, [...o.pts].reverse()));
    }
    const starts = lead < 1;
    const ends = tail < 1;
    const turns = corners[n].map((k, i) => (k ? alike.get(cornerKey(w.pts, i))! : 0));
    // it leaves the trunk, or joins it, on a round turn that is its own; where the trunk itself turns right after,
    // that turn is drawn with it, so it never stops short of a line that has already gone round
    const at = w.pts.map((_, i) => lengthOf(w.pts.slice(0, i + 1)));
    const inner = w.pts.map((_, i) => i).slice(1, -1);
    const join = whole - tail;
    // the one it shares the trunk with may turn off it where this one goes straight on: that turn starts before here
    const straightOn = (v: number) => (inner.some((i) => Math.abs(at[i] - v) < 0.5) ? 0 : TURN_IN);
    let a = starts ? 0 : Math.max(0, lead - straightOn(lead));
    let b = ends ? whole : Math.min(whole, join + straightOn(join));
    if (!ends) for (const i of inner) if (at[i] > join - 0.5 && at[i] - turns[i] < b + 0.5) b = Math.max(b, at[i] + turns[i]);
    if (!starts) for (const i of inner.reverse()) if (at[i] < lead + 0.5 && at[i] + turns[i] > a - 0.5) a = Math.min(a, at[i] - turns[i]);
    const own = lead + tail >= whole - 1 ? [] : starts && ends ? w.pts : piece(w.pts, a, b);
    // does it share a turn with its trunk before it leaves it (rather than turn off it, or on to it, by itself)?
    const intoTurn = (v: number, tip: number, way: 1 | -1) => (way > 0 ? !ends : !starts) && inner.some((i) => (at[i] - v) * way > 0.5 && Math.abs(at[i] + turns[i] * way - tip) < 0.5);
    const first = w.pts.findIndex((_, i) => i > 0 && at[i] > a + 0.5) - 1;
    out.set(w.line.id, {
      pts: road(w.pts, cards, { start: 4, end: 4 }, (i) => turns[i]),
      own: shorter(road(own, cards, { start: starts ? 4 : 0, end: ends ? 4 : 0 }, (i) => turns[i + first] ?? turn), intoTurn(lead, a, -1), intoTurn(join, b, 1)),
      starts,
      ends,
      from: w.from,
      to: w.to,
    });
  });
  return out;
}

/** no way through (a card over the one it reads, say): straight from door to door, so the line is still there to see */
function straightOver(from: Door[], to: Door[]) {
  const best = (ds: Door[]) => ds.reduce((a, b) => (b.cost < a.cost ? b : a));
  const a = best(from);
  const b = best(to);
  const p = (d: Door): P => (flat(d.side) ? { x: d.edge, y: d.at } : { x: d.at, y: d.edge });
  const [s, t] = [p(a), p(b)];
  const pts = flat(a.side) ? [s, { x: (s.x + t.x) / 2, y: s.y }, { x: (s.x + t.x) / 2, y: t.y }, t] : [s, { x: s.x, y: (s.y + t.y) / 2 }, { x: t.x, y: (s.y + t.y) / 2 }, t];
  return { pts: straighten(pts), from: a.side, to: b.side };
}

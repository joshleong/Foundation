/**
 * The way between two cards through the gaps between the others (DESIGN §5.1 rule 11). One search for every line
 * on the grid that can't take the plain road: a data channel, which may leave and arrive by any side of its cards,
 * and a wire whose road is blocked, which may not.
 *
 * The cards make a `Floor`: the lines a road may run along (beside each card, and down the middle of each gap) and
 * what each piece of them costs. `findWay` walks it from one card's doors to the other's: shortest first, a bend
 * costing as much as BEND px, never through a card. Lines already laid count: one that ends at the same card is
 * cheap to join (so several gather into one trunk), any other is dear to lie on or cross.
 *
 * Pure: rects in, corners out. The roads are drawn round by wireGeometry.ts `road`.
 */

import type { P, Rect, Side } from "./wireGeometry";

/** a side of a card a line may use: a run of it (`lo`..`hi`), where it would rather be (`at`), and what choosing it costs */
export interface Door {
  side: Side;
  /** the side's own x (left, right) or y (top, bottom) */
  edge: number;
  lo: number;
  hi: number;
  at: number;
  /** how far it runs straight before it may turn */
  lead: number;
  cost: number;
}

/** a way: its corners, end to end */
export interface Way {
  pts: P[];
  from: Side;
  to: Side;
}

const BEND = 60; // a bend costs as much as this many px of road
const SLIDE = 1.1; // per px a line meets a side away from where it would rather: worth it to save a bend, not to save road
const BESIDE = 14; // how far a road keeps from a card it passes, where there is room
const TIGHT = 7; // nearer than this to a card costs twice
const WIDE_GAP = 260; // a gap up to this wide has a road down its middle
const JOIN = 0.45; // a px along a trunk that ends at the same card
const ALONG = 0.6; // extra per px lying on a line that goes somewhere else
const CROSS = 36; // crossing one
const PULL = 0.002; // of two equal ways, the one that turns nearer the middle: per px each turn is from it

const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
const OUT: Record<Side, number> = { right: 0, bottom: 1, left: 2, top: 3 };

const across = (s: Side) => s === "left" || s === "right";
const outward = (d: Door) => d.edge + (d.side === "right" || d.side === "bottom" ? d.lead : -d.lead);

/** sorted, with near-duplicates (under 1 px) taken out */
function lines(raw: number[]): Float64Array {
  raw.sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of raw) if (!out.length || v - out[out.length - 1] > 1) out.push(v);
  return Float64Array.from(out);
}

/** the index of the grid line at v (the nearest) */
function lineAt(xs: Float64Array, v: number): number {
  let lo = 0;
  let hi = xs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && Math.abs(xs[lo - 1] - v) <= Math.abs(xs[lo] - v) ? lo - 1 : lo;
}

export class Floor {
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  private readonly nx: number;
  private readonly ny: number;
  /** what a px of each piece costs, rightward (h) and downward (v) from its node: Infinity through a card */
  private readonly h: Float32Array;
  private readonly v: Float32Array;
  private readonly dist: Float64Array;
  private readonly prev: Int32Array;
  private readonly seen: Uint32Array;
  private readonly done: Uint32Array;
  private run = 0;
  /** the ways laid so far, as nodes */
  private readonly laid = new Map<string, Int32Array>();

  constructor(cards: Rect[], doors: Door[], bounds?: Rect | null) {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const r of cards) {
      xs.push(r.x - BESIDE, r.x + r.w + BESIDE);
      ys.push(r.y - BESIDE, r.y + r.h + BESIDE);
      for (const s of cards) {
        const gx = s.x - (r.x + r.w);
        if (gx > 3 && gx < WIDE_GAP) xs.push(r.x + r.w + gx / 2);
        const gy = s.y - (r.y + r.h);
        if (gy > 3 && gy < WIDE_GAP) ys.push(r.y + r.h + gy / 2);
      }
    }
    const inX = bounds ? xs.filter((x) => x > bounds.x + 2 && x < bounds.x + bounds.w - 2) : xs;
    const inY = bounds ? ys.filter((y) => y > bounds.y + 2 && y < bounds.y + bounds.h - 2) : ys;
    for (const d of doors) {
      (across(d.side) ? inX : inY).push(outward(d));
      (across(d.side) ? inY : inX).push(d.at);
    }
    this.xs = lines(inX);
    this.ys = lines(inY);
    const nx = (this.nx = this.xs.length);
    const ny = (this.ny = this.ys.length);
    this.h = new Float32Array(nx * ny).fill(1);
    this.v = new Float32Array(nx * ny).fill(1);
    this.dist = new Float64Array(nx * ny * 4);
    this.prev = new Int32Array(nx * ny * 4);
    this.seen = new Uint32Array(nx * ny * 4);
    this.done = new Uint32Array(nx * ny * 4);
    for (const r of cards) {
      this.shade(this.h, this.xs, this.ys, r.x, r.x + r.w, r.y, r.y + r.h, 1, nx);
      this.shade(this.v, this.ys, this.xs, r.y, r.y + r.h, r.x, r.x + r.w, nx, 1);
    }
  }

  /** price the pieces that run along `us` through a card (never) or tight beside it (twice) */
  private shade(cost: Float32Array, us: Float64Array, vs: Float64Array, u0: number, u1: number, v0: number, v1: number, du: number, dv: number) {
    for (let j = 0; j < vs.length; j++) {
      const v = vs[j];
      if (v <= v0 - TIGHT || v >= v1 + TIGHT) continue;
      const through = v > v0 + 0.5 && v < v1 - 0.5;
      for (let i = 0; i + 1 < us.length; i++) {
        if (us[i + 1] <= u0 + 0.5) continue;
        if (us[i] >= u1 - 0.5) break;
        const k = i * du + j * dv;
        cost[k] = through ? Infinity : Math.max(cost[k], 2);
      }
    }
  }

  /** the nodes a door opens on: its own, or along the whole side when it slides */
  private nodesOf(d: Door): Array<{ node: number; cost: number }> {
    const { xs, ys, nx } = this;
    const flat = across(d.side);
    const u = lineAt(flat ? xs : ys, outward(d));
    const vs = flat ? ys : xs;
    const at = (j: number) => (flat ? j * nx + u : u * nx + j);
    if (d.hi - d.lo < 1) return [{ node: at(lineAt(vs, d.at)), cost: d.cost }];
    const out: Array<{ node: number; cost: number }> = [];
    for (let j = 0; j < vs.length; j++) if (vs[j] >= d.lo && vs[j] <= d.hi) out.push({ node: at(j), cost: d.cost + Math.abs(vs[j] - d.at) * SLIDE });
    return out;
  }

  /**
   * The cheapest way from any of `from` to any of `to`, or null when the cards leave none. `kin` names the ways laid
   * before that end at one of the same cards; `pull` is where a turn would rather be.
   */
  findWay(id: string, from: Door[], to: Door[], opts: { kin?: Set<string>; pull?: P } = {}): Way | null {
    const { xs, ys, nx, ny, h, v, dist, prev, seen, done } = this;
    const run = ++this.run;
    // the lines already here: a trunk to join, or something to keep off
    const shareH = new Map<number, number>();
    const shareV = new Map<number, number>();
    const crossH = new Set<number>(); // nodes a line runs through downward: dear to pass sideways
    const crossV = new Set<number>();
    let joins = false;
    for (const [other, nodes] of this.laid) {
      const kin = opts.kin?.has(other) ?? false;
      joins ||= kin;
      for (let i = 1; i < nodes.length; i++) {
        const p = Math.min(nodes[i - 1], nodes[i]);
        const flat = Math.abs(nodes[i] - nodes[i - 1]) === 1;
        const m = flat ? shareH : shareV;
        const had = m.get(p);
        if (kin) m.set(p, JOIN);
        else if (had !== JOIN) m.set(p, 1 + ALONG);
        if (!kin && i > 1) (flat ? crossV : crossH).add(nodes[i - 1]);
      }
    }
    const goals = new Map<number, Array<{ cost: number; dir: number; door: Door }>>();
    let gx0 = Infinity, gx1 = -Infinity, gy0 = Infinity, gy1 = -Infinity;
    for (const d of to)
      for (const n of this.nodesOf(d)) {
        const list = goals.get(n.node) ?? [];
        list.push({ cost: n.cost + d.lead, dir: (OUT[d.side] + 2) % 4, door: d });
        goals.set(n.node, list);
        const x = xs[n.node % nx], y = ys[(n.node / nx) | 0];
        gx0 = Math.min(gx0, x); gx1 = Math.max(gx1, x); gy0 = Math.min(gy0, y); gy1 = Math.max(gy1, y);
      }
    const rate = joins ? JOIN : 1;
    const left = (node: number) => {
      const x = xs[node % nx], y = ys[(node / nx) | 0];
      return rate * (Math.max(gx0 - x, 0, x - gx1) + Math.max(gy0 - y, 0, y - gy1));
    };
    // a binary heap of (cost + what is left at least, state)
    const keys: number[] = [];
    const vals: number[] = [];
    const push = (k: number, s: number) => {
      let i = keys.length;
      keys.push(k); vals.push(s);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (keys[p] <= k) break;
        keys[i] = keys[p]; vals[i] = vals[p]; i = p;
      }
      keys[i] = k; vals[i] = s;
    };
    const pop = () => {
      const top = vals[0];
      const k = keys.pop()!;
      const s = vals.pop()!;
      const n = keys.length;
      if (n) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= n) break;
          if (c + 1 < n && keys[c + 1] < keys[c]) c++;
          if (keys[c] >= k) break;
          keys[i] = keys[c]; vals[i] = vals[c]; i = c;
        }
        keys[i] = k; vals[i] = s;
      }
      return top;
    };
    const relax = (state: number, d: number, back: number) => {
      if (seen[state] === run && dist[state] <= d) return;
      seen[state] = run;
      dist[state] = d;
      prev[state] = back;
      push(d + left(state >> 2), state);
    };
    const doorOf = new Map<number, Door>();
    for (const d of from)
      for (const n of this.nodesOf(d)) {
        const state = n.node * 4 + OUT[d.side];
        const cost = n.cost + d.lead;
        if (seen[state] === run && dist[state] <= cost) continue;
        doorOf.set(state, d);
        relax(state, cost, -1);
      }
    let best = Infinity;
    let end = -1;
    let arrive: Door | null = null;
    while (keys.length) {
      if (keys[0] >= best) break;
      const state = pop();
      if (done[state] === run) continue;
      done[state] = run;
      const node = state >> 2;
      const dir = state & 3;
      const d0 = dist[state];
      for (const g of goals.get(node) ?? []) {
        if (((dir + 2) & 3) === g.dir) continue; // it would have to turn back on itself
        const c = d0 + g.cost + (dir === g.dir ? 0 : BEND);
        if (c < best) {
          best = c;
          end = state;
          arrive = g.door;
        }
      }
      const i = node % nx;
      const j = (node / nx) | 0;
      for (let k = 0; k < 4; k++) {
        if (k === ((dir + 2) & 3)) continue;
        const ni = i + DX[k];
        const nj = j + DY[k];
        if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
        const to2 = nj * nx + ni;
        const piece = Math.min(node, to2);
        const flat = (k & 1) === 0;
        const price = flat ? h[piece] : v[piece];
        if (price === Infinity) continue;
        const len = flat ? Math.abs(xs[ni] - xs[i]) : Math.abs(ys[nj] - ys[j]);
        let c = d0 + len * price * ((flat ? shareH : shareV).get(piece) ?? 1);
        if (k !== dir) c += BEND + (opts.pull ? PULL * (Math.abs(xs[i] - opts.pull.x) + Math.abs(ys[j] - opts.pull.y)) : 0);
        if ((flat ? crossH : crossV).has(to2)) c += CROSS;
        relax(to2 * 4 + k, c, state);
      }
    }
    if (end < 0 || !arrive) return null;
    const nodes: number[] = [];
    let s = end;
    let first = end;
    for (; s >= 0; s = prev[s]) {
      nodes.push(s >> 2);
      first = s;
    }
    nodes.reverse();
    this.laid.set(id, Int32Array.from(nodes));
    const leave = doorOf.get(first)!;
    const pt = (n: number): P => ({ x: xs[n % nx], y: ys[(n / nx) | 0] });
    const sill = (d: Door, n: P): P => (across(d.side) ? { x: d.edge, y: n.y } : { x: n.x, y: d.edge });
    const corners: P[] = [sill(leave, pt(nodes[0]))];
    for (let n = 0; n < nodes.length; n++) corners.push(pt(nodes[n]));
    corners.push(sill(arrive, corners[corners.length - 1]));
    return { pts: straighten(corners), from: leave.side, to: arrive.side };
  }
}

/** only the corners of an orthogonal way: no repeats, nothing along a straight */
export function straighten(pts: P[]): P[] {
  const out: P[] = [];
  for (const p of pts) {
    const a = out[out.length - 1];
    if (a && Math.abs(a.x - p.x) < 0.01 && Math.abs(a.y - p.y) < 0.01) continue;
    const z = out[out.length - 2];
    if (z && a && ((Math.abs(z.x - a.x) < 0.01 && Math.abs(a.x - p.x) < 0.01) || (Math.abs(z.y - a.y) < 0.01 && Math.abs(a.y - p.y) < 0.01))) out.pop();
    out.push(p);
  }
  return out;
}

/** a door at one fixed point: a port's */
export const portDoor = (side: Side, p: P, lead: number): Door => {
  const flat = across(side);
  const at = flat ? p.y : p.x;
  return { side, edge: flat ? p.x : p.y, lo: at, hi: at, at, lead, cost: 0 };
};

/** a way's inner runs moved sideways by `off` (parallel lanes); its two ends stay where they are */
export function shiftInner(pts: P[], off: number): P[] {
  if (!off || pts.length < 4) return pts;
  const out = pts.map((p) => ({ ...p }));
  for (let i = 1; i < pts.length - 2; i++) {
    const flat = Math.abs(pts[i].y - pts[i + 1].y) < 0.01;
    if (flat) out[i].y = out[i + 1].y = pts[i].y + off;
    else out[i].x = out[i + 1].x = pts[i].x + off;
  }
  return out;
}

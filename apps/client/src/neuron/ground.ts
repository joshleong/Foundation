/**
 * The neuron view's ground (2026-12-30, Josh: "take away the shiba graphic background and convert it into a new type of
 * dot grid background to distinguish it from the normal grid").
 *
 * The grid is paper with square dots 28 px apart. This is its underside: the carrier's grey, a finer lattice set like
 * the five on a die, and the dots themselves are the drawing. Where a road carries data the dots under it swell, in
 * the data's tone, widest along the line, as a halftone prints a shade: how wide says how much. A wired road with
 * nothing on it is a faint bed. What only could be leaves the ground as it is.
 *
 * Pure: NeuronGround.tsx paints it, the tests read it without a browser. The lattice is the stylesheet's
 * (`.neuron-stage` background), so a swollen dot always lies over a resting one.
 */

import { walkOf } from "../shell/pathWalk";
import type { Amount } from "../shell/flowScore";

/** the lattice's square: a dot at its middle and one at its corners */
export const PITCH = 16;
/** how far either side of its line a road's bed reaches, by how much it carries */
const REACH: Record<Amount, number> = { 1: 18, 2: 25, 3: 33 };
const BARE = 15;
/** a dot's radius: on the line, and at rest */
const FULL = 3.1;
const FAINT = 1.7;
export const REST = 0.8;

export interface GroundRoad {
  id: string;
  d: string;
  /** moved right by this much (a road drawn in the column's own space) */
  dx?: number;
  live: boolean;
  amount: Amount | null;
  /** kept clear for words */
  clear?: { x: number; y: number; w: number; h: number };
}
export interface Dot {
  x: number;
  y: number;
  r: number;
  /** 0 to 1: how far along the road it lies, for a delivery passing over it */
  t: number;
}

/** the lattice's dots within `reach` of a point */
export function latticeNear(x: number, y: number, reach: number): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  const h = PITCH / 2;
  for (let j = Math.ceil((y - reach) / h); j * h <= y + reach; j++)
    for (let i = Math.ceil((x - reach) / h); i * h <= x + reach; i++) if ((i + j) % 2 === 0 && (i * h - x) ** 2 + (j * h - y) ** 2 <= reach * reach) out.push({ x: i * h, y: j * h });
  return out;
}

/** the dots one road swells */
export function bedOf(road: GroundRoad): Dot[] {
  const walk = walkOf(road.d);
  if (!walk?.length) return [];
  const reach = road.live ? REACH[road.amount ?? 1] : BARE;
  const most = road.live ? FULL : FAINT;
  const near = new Map<string, Dot & { dist: number }>();
  const steps = Math.max(1, Math.ceil(walk.length / 6));
  for (let s = 0; s <= steps; s++) {
    const p = walk.at((walk.length * s) / steps);
    const px = p.x + (road.dx ?? 0);
    for (const q of latticeNear(px, p.y, reach)) {
      const c = road.clear;
      if (c && q.x > c.x && q.x < c.x + c.w && q.y > c.y && q.y < c.y + c.h) continue;
      const dist = Math.hypot(q.x - px, q.y - p.y);
      const k = `${q.x},${q.y}`;
      const was = near.get(k);
      if (was && was.dist <= dist) continue;
      const fall = 1 - (dist / reach) ** 2;
      near.set(k, { ...q, dist, t: s / steps, r: REST + (most - REST) * fall });
    }
  }
  return [...near.values()].map(({ x, y, r, t }) => ({ x, y, r, t }));
}

/** how much more a dot swells as a delivery's front (0 to 1 along) passes over it */
export const swellAt = (t: number, front: number) => Math.max(0, 1 - Math.abs(t - front) / 0.14) * 1.9;

/**
 * Every wire layer on the grid (app/pipeline wires, table→map and formula
 * wires) publishes its routes here, so over/under is decided across all of
 * them: a formula wire can tunnel under an app wire and vice versa, with one
 * stable order (by id) everywhere.
 */

import { pipeCrossings, type Crossing, type P, type Rect } from "./wireGeometry";

/** `ground`: the line as it lies on the ground two towns stand on, before that is seen at a slant (city/routes.ts); drawn squashed */
export type WireRoute = { pts: P[]; d: string; clip: Rect | null; ground?: string };
type Layer = "ports" | "sheet";
export type RouteHit = { id: string; layer: Layer };
const layers = new Map<Layer, Map<string, WireRoute>>();
let version = 0;
let cache: { version: number; crossings: Map<string, Crossing[]> } | null = null;

export function publishRoutes(layer: Layer, routes: Map<string, WireRoute>) {
  const prev = layers.get(layer);
  layers.set(layer, routes);
  // A changed clip affects hover immediately. Only a changed path needs new crossings.
  if (prev?.size === routes.size) {
    let changed = false;
    for (const [id, route] of routes) {
      if (prev.get(id)?.d !== route.d) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
  }
  version++;
}

export function unpublishRoutes(layer: Layer) {
  if (layers.delete(layer)) version++;
}

/** Ends compete across both layers. A search on one layer follows the entire wire. */
export function routeNear(p: P, within: number, target: "ends" | Layer): RouteHit | null {
  let best: RouteHit | null = null;
  let bestD = within * within;
  const scan = (layer: Layer, id: string, pts: P[], step: 1 | -1) => {
    let left = target === "ends" ? 96 : Infinity;
    for (let i = step === 1 ? 0 : pts.length - 1; pts[i + step] && left > 0; i += step) {
      const a = pts[i];
      const b = pts[i + step];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      if (!len2) continue;
      const len = Math.sqrt(len2);
      const t = Math.max(0, Math.min(1, left / len, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
      const d = (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2;
      if (d < bestD) {
        bestD = d;
        best = { id, layer };
      }
      left -= len;
    }
  };
  for (const [layer, routes] of layers) {
    if (target !== "ends" && target !== layer) continue;
    for (const [id, { pts, clip }] of routes) {
      if (clip && (p.x < clip.x || p.x > clip.x + clip.w || p.y < clip.y || p.y > clip.y + clip.h)) continue;
      scan(layer, id, pts, 1);
      if (target === "ends") scan(layer, id, pts, -1);
    }
  }
  return best;
}

export function routesVersion() {
  return version;
}

/** crossings over every published route, computed once per change */
export function allCrossings(): Map<string, Crossing[]> {
  if (cache?.version === version) return cache.crossings;
  const routes: { id: string; points: P[] }[] = [];
  for (const m of layers.values()) for (const [id, { pts: points }] of m) routes.push({ id, points });
  cache = { version, crossings: pipeCrossings(routes) };
  return cache.crossings;
}

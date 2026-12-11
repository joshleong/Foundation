/**
 * Every wire layer on the grid (app/pipeline wires, table→map and formula
 * wires) publishes its routes here, so over/under is decided across all of
 * them: a formula wire can tunnel under an app wire and vice versa, with one
 * stable order (by id) everywhere.
 */

import { pipeCrossings, type Crossing, type P } from "./wireGeometry";

const layers = new Map<string, Map<string, P[]>>();
let version = 0;
let cache: { version: number; crossings: Map<string, Crossing[]> } | null = null;

/** publish a layer's routes; cheap when nothing changed */
export function publishRoutes(layer: string, routes: Map<string, P[]>, signature: string) {
  const prev = layers.get(layer) as (Map<string, P[]> & { sig?: string }) | undefined;
  if (prev?.sig === signature) return;
  const next = new Map(routes) as Map<string, P[]> & { sig?: string };
  next.sig = signature;
  layers.set(layer, next);
  version++;
}

export function unpublishRoutes(layer: string) {
  if (layers.delete(layer)) version++;
}

/**
 * The published wire nearest a point, within `within` (world px), in one layer: how a wire lying under a section's
 * paper is found by the pointer (AgentLayer), which can't reach it through the section.
 */
export function routeNear(p: P, within: number, layer: string): string | null {
  let best: string | null = null;
  let bestD = within;
  for (const [id, pts] of layers.get(layer) ?? []) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
      const d = Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
      if (d < bestD) {
        bestD = d;
        best = id;
      }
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
  for (const m of layers.values()) for (const [id, points] of m) routes.push({ id, points });
  cache = { version, crossings: pipeCrossings(routes) };
  return cache.crossings;
}

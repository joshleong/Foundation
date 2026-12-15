/**
 * The neuron view's roads and where its nodes float (2026-12-01, Josh: "free floating on the left side, and have
 * the angled thick roads into the node … outlining the grid to distinguish the inputs and outputs").
 *
 * A road runs left to right, from a node's edge to a port on the column's edge (or from a port out to a node): a straight
 * lead, one S-curve, a straight lead in that carries its words (DESIGN.md, wires row 12s).
 *
 * Pure: the view measures, this decides, the tests read it without a browser.
 */

export interface P {
  x: number;
  y: number;
}

export interface RoadOpts {
  /** the straight run out of the source */
  leadOut?: number;
  /** the straight run into the target (the words ride it) */
  leadIn?: number;
  /** how far the curve swells off the line between its leads: a strand of a bundle bows out and comes back to the
   * same ends, so every strand starts and stops where its road does */
  bow?: number;
}

const n1 = (v: number) => Math.round(v * 10) / 10;

/**
 * A connection from `a` to `b` (a is left of b), drawn as an infographic draws a flow (2026-12-11, row 12s): a straight
 * lead out, one S-curve with level tangents at both ends, a straight lead in. The leads give way to the curve when
 * the run is short. Returns the SVG path and the leads it kept.
 */
export function curvePath(a: P, b: P, opts: RoadOpts = {}): { d: string; leadIn: number; leadOut: number } {
  const dx = Math.max(0, b.x - a.x);
  let leadIn = Math.min(opts.leadIn ?? 48, dx * 0.6);
  let leadOut = Math.min(opts.leadOut ?? 20, Math.max(0, dx - leadIn) * 0.5);
  // the curve keeps at least three tenths of the run (more for a steep climb, up to four tenths): the lead in, where the
  // words ride, gives way last
  const keep = Math.min(dx, Math.max(dx * 0.3, Math.min(Math.abs(b.y - a.y) * 0.25, dx * 0.4)));
  const spare = dx - leadIn - leadOut;
  if (spare < keep) {
    const cut = Math.min(leadIn + leadOut, keep - spare);
    const share = leadIn + leadOut ? leadIn / (leadIn + leadOut) : 0.5;
    leadIn -= cut * share;
    leadOut -= cut * (1 - share);
  }
  const x1 = a.x + leadOut;
  const x2 = b.x - leadIn;
  const k = (x2 - x1) * 0.5;
  const bow = opts.bow ?? 0;
  const d = `M${n1(a.x)} ${n1(a.y)} L${n1(x1)} ${n1(a.y)} C${n1(x1 + k)} ${n1(a.y + bow)} ${n1(x2 - k)} ${n1(b.y + bow)} ${n1(x2)} ${n1(b.y)} L${n1(b.x)} ${n1(b.y)}`;
  return { d, leadIn, leadOut };
}

/** how far along x each node sits from its field's outer edge, as a share of the room it has: a scatter, not a column */
const DRIFT = [0, 0.62, 0.24, 0.86, 0.42, 0.1, 0.72];

export interface FieldOpts {
  /** the field's size */
  w: number;
  h: number;
  nodeW: number;
  /** kept clear beside the column for the roads' leads and labels */
  reserve: number;
  top: number;
  gap: number;
}

/**
 * Where nodes float in a field: one under the other in the order given, each drifted sideways by a different
 * amount, and spread down the field's height when there is height to spare. `x` is measured from the field's
 * outer edge (the view mirrors it for the right-hand field).
 */
export function floatNodes(heights: number[], f: FieldOpts): P[] {
  const free = Math.max(0, f.w - f.nodeW - f.reserve);
  const total = heights.reduce((a, h) => a + h, 0) + Math.max(0, heights.length - 1) * f.gap;
  const spare = Math.max(0, f.h - f.top - total - 24);
  const air = heights.length ? Math.min(72, spare / (heights.length + 1)) : 0;
  let y = f.top + air;
  return heights.map((h, i) => {
    const p = { x: Math.round(free * DRIFT[i % DRIFT.length]), y: Math.round(y) };
    y += h + f.gap + air;
    return p;
  });
}

/** how far down a field its nodes reach (the stage grows to hold them) */
export function fieldBottom(heights: number[], at: P[]): number {
  return heights.reduce((m, h, i) => Math.max(m, (at[i]?.y ?? 0) + h), 0);
}

/**
 * Where each road meets the column's edge: one port per node, in the nodes' own top-to-bottom order (so roads
 * don't cross), evenly pitched about `centre`, inside `[top, bottom]`. Returns a y per node, in the order given.
 */
export function portYs(nodeYs: number[], band: { top: number; bottom: number; centre: number }, pitch = 46, minPitch = 20): number[] {
  const n = nodeYs.length;
  if (!n) return [];
  const room = Math.max(0, band.bottom - band.top);
  const step = n > 1 ? Math.max(minPitch, Math.min(pitch, room / (n - 1))) : 0;
  const span = step * (n - 1);
  const start = Math.min(Math.max(band.centre - span / 2, band.top), Math.max(band.top, band.bottom - span));
  const order = nodeYs.map((y, i) => [y, i] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = new Array<number>(n);
  order.forEach(([, i], rank) => (out[i] = Math.round(start + rank * step)));
  return out;
}

/** keep a node inside its field */
export function clampTo(p: P, size: { w: number; h: number }, field: { w: number; h: number }, pad = 8): P {
  return { x: Math.min(Math.max(pad, p.x), Math.max(pad, field.w - size.w - pad)), y: Math.min(Math.max(pad, p.y), Math.max(pad, field.h - size.h - pad)) };
}

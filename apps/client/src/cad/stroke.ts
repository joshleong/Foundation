/** A pen stroke on a part, between the pointer and the board: thinned to the points that make its line, and found again under an eraser. */
import { CAD_NOTE_POINTS } from "@foundation/protocol";

/** Ramer–Douglas–Peucker over x y z triples: no point of the line moves by more than `slack` */
export function thinned(points: readonly number[], slack: number): number[] {
  const n = points.length / 3;
  if (n <= 2) return [...points];
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: Array<[number, number]> = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = -1, most = slack;
    for (let i = a + 1; i < b; i++) {
      const d = offLine(points, i, a, b);
      if (d > most) (most = d), (far = i);
    }
    if (far > 0) (keep[far] = 1), stack.push([a, far], [far, b]);
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]);
  return out;
}

function offLine(p: readonly number[], i: number, a: number, b: number): number {
  const at = (k: number, m: number) => p[k * 3 + m];
  const d = [0, 1, 2].map((m) => at(b, m) - at(a, m));
  const v = [0, 1, 2].map((m) => at(i, m) - at(a, m));
  const len = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const t = len ? Math.min(1, Math.max(0, (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / len)) : 0;
  return Math.hypot(v[0] - d[0] * t, v[1] - d[1] * t, v[2] - d[2] * t);
}

/** a drawn line as it is kept: few enough points for a board entry, each to a ten-thousandth of the part's radius */
export function keptStroke(points: readonly number[], radius: number): number[] {
  let slack = radius * 0.002;
  let out = thinned(points, slack);
  while (out.length > CAD_NOTE_POINTS * 3) out = thinned(points, (slack *= 1.6));
  return rounded(out, radius);
}
export function rounded(points: readonly number[], radius: number): number[] {
  const digits = Math.min(8, Math.max(0, Math.ceil(4 - Math.log10(radius || 1))));
  return points.map((v) => Number(v.toFixed(digits)));
}

/** how far a point is from a line drawn on the frame (its points in pixels, in order) */
export function nearLine(x: number, y: number, line: ReadonlyArray<{ x: number; y: number }>): number {
  let best = Infinity;
  for (let i = 0; i < line.length; i++) {
    const a = line[i], b = line[i + 1] ?? a;
    const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
    const t = len ? Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(x - a.x - dx * t, y - a.y - dy * t));
  }
  return best;
}

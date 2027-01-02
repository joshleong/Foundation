/** The part of a drawing that is meant: drawn round by hand or as a box, or a thing that was found in it (docs/drawings.md, Asking for a change). */
import type { PointerEvent as Press } from "react";
import type { VectorBox } from "@foundation/protocol";
import { boxOf } from "@foundation/protocol";
import { gap, type Pt } from "../path";
import type { Desk, View } from "../toolsDesk";

/** lines round what is meant, in the sheet's own space and the order they were drawn: each adds to it, or takes away */
export interface Ring {
  pts: Pt[];
  less?: true;
}
export type Area = Ring[];
/** a thing found in the drawing, where it lies on the sheet */
export interface Found {
  name: string;
  pts: Pt[];
}
export type AreaBy = "hand" | "box";

/** is a place inside a line that closes on itself */
export function inRing(pts: readonly Pt[], [x, y]: readonly [number, number]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [[ax, ay], [bx, by]] = [pts[i]!, pts[j]!];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}
const sizeOf = (pts: readonly Pt[]) => {
  const b = boxOf(pts);
  return b ? b.w * b.h : 0;
};
/** the smallest thing found under a place: a cup on a table is the cup */
export const foundAt = (found: readonly Found[], p: Pt): Found | undefined => found.filter((f) => inRing(f.pts, p)).sort((a, b) => sizeOf(a.pts) - sizeOf(b.pts))[0];
export const areaBox = (a: Area): VectorBox | null => boxOf(a.filter((r) => !r.less).flatMap((r) => r.pts));

export function areaPress(e: Press, desk: Desk, { by, area, found, set, draft }: { by: AreaBy; area: Area; found: readonly Found[]; set(a: Area): void; draft(r: Ring | null): void }) {
  const from = desk.at(e);
  const pts: Pt[] = [from];
  const less = e.altKey ? { less: true as const } : {};
  // Shift adds to what is there, Alt takes from it, and a plain press starts again
  const kept = e.shiftKey || e.altKey ? area : [];
  const near = 2 / desk.view.k;
  desk.drag(
    e,
    (ev) => {
      const to = desk.at(ev);
      if (by === "box") pts.splice(0, pts.length, from, [to[0], from[1]], to, [from[0], to[1]]);
      else if (gap(to, pts[pts.length - 1]!) > near) pts.push(to);
      draft({ pts: [...pts], ...less });
    },
    (done) => {
      draft(null);
      if (!done) return;
      if (pts.length > 2 && sizeOf(pts) * desk.view.k ** 2 > 16) return set([...kept, { pts, ...less }]);
      const thing = foundAt(found, from);
      set(thing ? [...kept, { pts: thing.pts, ...less }] : kept);
    },
  );
}

const line = (pts: readonly Pt[], v: View) => `M${pts.map(([x, y]) => `${(x * v.k + v.x).toFixed(1)} ${(y * v.k + v.y).toFixed(1)}`).join("L")}Z`;
export function AreaOver({ area, draft, found, over, view }: { area: Area; draft: Ring | null; found: readonly Found[]; /** the thing pointed at in the panel's list */ over: string | null; view: View }) {
  return (
    <>
      {found.map((f, i) => <path key={i} className="vector-found" data-over={over === f.name || undefined} d={line(f.pts, view)} data-vector-found={f.name} />)}
      {[...area, ...(draft ? [draft] : [])].map((r, i) => (
        <g key={i} className="vector-area" data-less={r.less}>
          <path d={line(r.pts, view)} />
          <path className="is-dash" d={line(r.pts, view)} />
        </g>
      ))}
    </>
  );
}

/** an area drawn in one colour on another: `to` takes the sheet's space to the canvas */
export function layArea(g: CanvasRenderingContext2D, area: Area, to: (p: Pt) => Pt, [yes, no]: readonly [string, string]) {
  g.fillStyle = no;
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  for (const r of area) {
    g.beginPath();
    r.pts.forEach((p, i) => (i ? g.lineTo(...to(p)) : g.moveTo(...to(p))));
    g.closePath();
    g.fillStyle = r.less ? no : yes;
    g.fill();
  }
}

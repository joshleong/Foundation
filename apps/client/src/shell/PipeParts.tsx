/**
 * A data line as it is drawn, the same in both wire layers (DESIGN §5.1 rules 6 and 7b): at rest one thin line that
 * is there at its two ends and nearly gone between them; lit, the road, its line and the data on it. React makes the
 * parts once; what moves (paths, the fade's direction, the tunnel) is written here, and only when a road changed.
 */

import { applyWireClip } from "../state/store";
import type { PlannedRoute } from "./wirePlan";
import { tunnelGeometry, type Crossing, type P } from "./wireGeometry";

const safe = (id: string) => id.replace(/[^\w-]/g, "_");

/** a line is itself for this much of its length from each end, then lets go (grid px) */
const FADE = 130;

/** the fade: along the line from its first point to its last, `ends` px of it at each end (none where it joins a trunk) */
export function fadeOf(own: { pts: P[]; starts: boolean; ends: boolean }) {
  const a = own.pts[0] ?? { x: 0, y: 0 };
  const b = own.pts[own.pts.length - 1] ?? a;
  const f = Math.min(0.45, FADE / (Math.hypot(b.x - a.x, b.y - a.y) || 1));
  return { a, b, stops: [own.starts ? f : 0, own.ends ? 1 - f : 1] as const };
}

/** the parts drawn at rest, from a road (the design page draws them still) */
export function PipeRest({ id, own, d }: { id: string; own: { pts: P[]; starts: boolean; ends: boolean }; d: string }) {
  const { a, b, stops } = fadeOf(own);
  return (
    <>
      <linearGradient id={`fade-${safe(id)}`} className="pipe-fade" gradientUnits="userSpaceOnUse" x1={a.x} y1={a.y} x2={b.x} y2={b.y}>
        <stop offset={0} className={own.starts ? "is-end" : undefined} />
        <stop offset={stops[0]} />
        <stop offset={stops[1]} />
        <stop offset={1} className={own.ends ? "is-end" : undefined} />
      </linearGradient>
      <path className="pipe-rest" d={d} stroke={`url(#fade-${safe(id)})`} />
    </>
  );
}

export function PipeParts({ id }: { id: string }) {
  const key = safe(id);
  return (
    <>
      <defs>
        <linearGradient id={`fade-${key}`} className="pipe-fade" gradientUnits="userSpaceOnUse">
          <stop offset={0} />
          <stop offset={0} />
          <stop offset={1} />
          <stop offset={1} />
        </linearGradient>
        <clipPath id={`clip-${key}`} clipPathUnits="userSpaceOnUse">
          <rect />
        </clipPath>
        <mask id={`tun-${key}`} maskUnits="userSpaceOnUse">
          <rect fill="white" />
          <path className="tunnel-cut" fill="black" />
        </mask>
      </defs>
      <path className="pipe-trace" data-route />
      {/* the tunnel mask goes on only where this wire passes under another: a mask is a repaint each frame
          the camera moves on WebKit, and most wires never cross */}
      <g className="pipe-body" data-mask={`url(#tun-${key})`}>
        <path className="pipe-rest" stroke={`url(#fade-${key})`} />
        <path className="pipe-lane" data-route />
        <path className="pipe-wire" data-route />
        <path className="pipe-pulse" pathLength={100} data-route />
      </g>
      <path className="pipe-terminal" />
    </>
  );
}

const set = (el: Element | null | undefined, at: Record<string, string | number>) => {
  if (el) for (const [k, v] of Object.entries(at)) el.setAttribute(k, String(v));
};

/** write a road into its group (its two `circle.pipe-end`s included) */
export function writeRoute(g: SVGGElement, r: PlannedRoute) {
  applyWireClip(g, r.clip);
  g.querySelectorAll<SVGPathElement>("path[data-route]").forEach((p) => p.setAttribute("d", (p.dataset.route === "ground" && r.ground) || r.d));
  g.querySelector(".pipe-rest")?.setAttribute("d", r.own.d);
  const { a, b, stops } = fadeOf(r.own);
  const fade = g.querySelector("linearGradient");
  set(fade, { x1: a.x, y1: a.y, x2: b.x, y2: b.y });
  const stop = fade?.querySelectorAll("stop");
  if (stop) {
    set(stop[1], { offset: stops[0] });
    set(stop[2], { offset: stops[1] });
    stop[0]?.classList.toggle("is-end", r.own.starts);
    stop[3]?.classList.toggle("is-end", r.own.ends);
  }
  const ends = g.querySelectorAll("circle.pipe-end");
  const z = r.pts[r.pts.length - 1];
  set(ends[0], { cx: r.pts[0].x, cy: r.pts[0].y });
  set(ends[1], { cx: z.x, cy: z.y });
  // the tunnel mask covers just this wire (+40 px): a huge mask fails to rasterise
  const xs = r.pts.map((p) => p.x);
  const ys = r.pts.map((p) => p.y);
  const x = Math.min(...xs) - 40;
  const y = Math.min(...ys) - 40;
  const box = { x, y, width: Math.max(...xs) + 40 - x, height: Math.max(...ys) + 40 - y };
  const mask = g.querySelector("mask");
  set(mask, box);
  set(mask?.querySelector("rect"), box);
}

/** each group's tunnel as last written: one line moving asks about every line, and most didn't change */
const cut = new WeakMap<SVGGElement, string>();

/** cut a road where it passes under others */
export function writeTunnel(g: SVGGElement, pts: P[], crossings: Crossing[]) {
  const t = tunnelGeometry(pts, crossings, 13);
  const key = `${t.cut}|${t.terminals}`;
  if (cut.get(g) === key) return;
  cut.set(g, key);
  const under = t.cut.length > 0;
  g.querySelector(".tunnel-cut")?.setAttribute("d", t.cut);
  g.querySelector(".pipe-terminal")?.setAttribute("d", t.terminals);
  g.classList.toggle("is-under", under);
  const body = g.querySelector<SVGGElement>(".pipe-body");
  if (under) body?.setAttribute("mask", body.dataset.mask ?? "");
  else body?.removeAttribute("mask");
}

/**
 * How wide a resting line is drawn on the grid so it is about 1 px on the screen: in half-octave steps, and only
 * once the camera has rested, so a zoom doesn't repaint every line at every frame.
 */
export function restWidth(): (svg: SVGSVGElement | null, scale: number) => void {
  let seen = 0;
  let still = 0;
  let wrote = 0;
  return (svg, scale) => {
    still = scale === seen ? still + 1 : 0;
    seen = scale;
    if (!svg || (wrote && still < 12)) return;
    const w = Math.min(5, Math.max(0.5, 2 ** (Math.round(Math.log2(1 / (scale || 1)) * 2) / 2)));
    if (w === wrote) return;
    wrote = w;
    svg.style.setProperty("--wire-px", String(w));
  };
}

/**
 * Draws what flowScore.ts says onto the lines that are awake: one clock for a layer, and none at all while its lines
 * rest. A line wakes by the marks its layer already gives it (is-hover, is-picked, is-sending, a chain …), watched here,
 * so no layer renders for it. A line that was woken by a value arriving finishes the pass it is on.
 *
 * It plays nothing for a person who asked for less motion: the lines are lit and still there.
 */

import { VEHICLE_SHAPES } from "../neuron/vehicles";
import { walkOf, type Walk } from "./pathWalk";
import { LOOP_S, flowAt, type FlowFrame, type Score } from "./flowScore";

const NS = "http://www.w3.org/2000/svg";
/** what the lead is drawn as */
export const LEAD_SHAPE = "M6.5 0L-4.5 -5.5L-4.5 5.5z";
/** a number is a ring here: a dart beside the lead read as a second arrow */
const RING_SHAPE = "M-5.5 0a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0zM-2.4 0a2.4 2.4 0 1 1 4.8 0a2.4 2.4 0 1 1 -4.8 0z";

export interface FlowLayer {
  /** the lines awake now */
  awake: string;
  /** in a line: the path it runs */
  path: string;
  /** in a line: the group its marks are drawn in. Without one they are drawn in a layer of their own over this one: the
   *  grid's lines rest under the sections, and through a section's paper the marks' colours were washed out */
  host?: string;
  score(line: SVGGElement): Score;
  /** a mark's size on the grid, so it can still be read from further off */
  scale?(): number;
  /** seconds into its loop a line starts at, so neighbours don't march in step */
  phase?(line: SVGGElement): number;
  /** the camera has just moved or is far off: nothing is redrawn this frame */
  resting?(): boolean;
}

const less = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;

const el = <K extends keyof SVGElementTagNameMap>(name: K, cls: string, d?: string) => {
  const e = document.createElementNS(NS, name);
  e.setAttribute("class", cls);
  if (d) e.setAttribute("d", d);
  return e;
};

/** one line's marks, drawn into `host`; the design page draws a stopped moment with it too */
export function trainOn(host: SVGGElement, path: SVGPathElement, score: Score) {
  const g = el("g", "flow-train");
  g.setAttribute("aria-hidden", "true");
  const line = el("path", "flow-line");
  const body = el("path", "flow-body");
  const kind = el("path", `flow-mark is-kind is-${score.kind}`, score.kind === "dart" ? RING_SHAPE : VEHICLE_SHAPES[score.kind]);
  const lead = el("path", "flow-mark is-lead", LEAD_SHAPE);
  const ring = el("circle", "flow-landing");
  g.append(line, body, kind, lead, ring);
  host.append(g);
  let d = "";
  let walk: Walk | null = null;
  let length = 0;
  const window = (p: SVGPathElement, from: number, to: number) => p.setAttribute("stroke-dasharray", to - from > 0.5 ? `0 ${from.toFixed(1)} ${(to - from).toFixed(1)} ${length + 9}` : `0 ${length + 9}`);
  return {
    draw(t: number, scale = 1): FlowFrame | null {
      const now = path.getAttribute("d") ?? "";
      if (now !== d) {
        d = now;
        walk = walkOf(d);
        length = walk?.length ?? 0;
        line.setAttribute("d", d);
        body.setAttribute("d", d);
        if (walk) {
          const end = walk.at(length);
          ring.setAttribute("cx", String(end.x));
          ring.setAttribute("cy", String(end.y));
        }
      }
      g.style.display = length ? "" : "none";
      if (!walk || !length) return null;
      const f = flowAt(score, t, length);
      window(line, ...f.line);
      const at = new Map(f.riders.map((r) => [r.part, r]));
      const b = at.get("body");
      window(body, b ? b.at - (b.span * scale * b.grow) / 2 : 0, b ? b.at + (b.span * scale * b.grow) / 2 : 0);
      for (const [part, mark] of [["kind", kind], ["lead", lead]] as const) {
        const r = at.get(part);
        mark.style.display = r ? "" : "none";
        if (!r) continue;
        const p = walk.at(r.at);
        mark.setAttribute("transform", `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${p.turn.toFixed(1)}) scale(${(r.grow * scale).toFixed(3)})`);
      }
      ring.setAttribute("r", f.landing === null ? "0" : ((4 + 11 * (1 - (1 - f.landing) ** 3)) * scale).toFixed(1));
      ring.setAttribute("opacity", f.landing === null ? "0" : (1 - f.landing).toFixed(2));
      return f;
    },
    remove: () => g.remove(),
  };
}

interface Playing {
  host: SVGGElement;
  train: ReturnType<typeof trainOn>;
  since: number;
  /** woken by a value alone: when that is over, it goes on to the end of its pass */
  sent: boolean;
  /** seconds into its run it ends at */
  until: number;
}

/** watch a layer's lines and play the ones that wake; returns how to stop */
export function playFlow(svg: SVGSVGElement, layer: FlowLayer): () => void {
  const playing = new Map<SVGGElement, Playing>();
  let raf = 0;
  const over = layer.host ? null : el("svg", "flow-layer");
  if (over) svg.after(over);
  const hostOf = (line: SVGGElement) => {
    if (layer.host) return line.querySelector<SVGGElement>(layer.host);
    const g = el("g", "flow-over");
    g.dataset.line = line.dataset.wire ?? line.dataset.to ?? "";
    if (line.dataset.chain) g.dataset.chain = line.dataset.chain;
    g.style.setProperty("--tone", getComputedStyle(line).getPropertyValue("--wire-tone"));
    over!.append(g);
    return g;
  };
  const stop = (line: SVGGElement) => {
    const p = playing.get(line);
    p?.train.remove();
    if (over) p?.host.remove();
    playing.delete(line);
    line.removeAttribute("data-flowing");
  };
  const look = () => {
    const awake = new Set(less?.matches ? [] : svg.querySelectorAll<SVGGElement>(layer.awake));
    for (const [line, p] of playing) {
      if (!line.isConnected || less?.matches || (!awake.has(line) && !p.sent)) stop(line);
      else if (awake.has(line)) Object.assign(p, { sent: line.classList.contains("is-sending"), until: Infinity });
      else if (p.until === Infinity) p.until = Math.ceil((performance.now() - p.since) / 1000 / LOOP_S) * LOOP_S;
    }
    for (const line of awake) {
      if (playing.has(line)) continue;
      const path = line.querySelector<SVGPathElement>(layer.path);
      const host = path && hostOf(line);
      if (!path || !host) continue;
      playing.set(line, { host, train: trainOn(host, path, layer.score(line)), since: performance.now() - (layer.phase?.(line) ?? 0) * 1000, sent: line.classList.contains("is-sending"), until: Infinity });
      line.setAttribute("data-flowing", "");
    }
    if (playing.size && !raf) raf = requestAnimationFrame(tick);
  };
  const tick = (now: number) => {
    raf = 0;
    const rest = layer.resting?.();
    const scale = layer.scale?.() ?? 1;
    for (const [line, p] of playing) {
      const t = (now - p.since) / 1000;
      if (t >= p.until) stop(line);
      else if (!rest && t >= 0) p.train.draw(t, scale);
    }
    if (playing.size) raf = requestAnimationFrame(tick);
  };
  const seen = new MutationObserver(look);
  seen.observe(svg, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "data-over", "data-chain"] });
  less?.addEventListener("change", look);
  look();
  return () => {
    seen.disconnect();
    less?.removeEventListener("change", look);
    cancelAnimationFrame(raf);
    for (const line of [...playing.keys()]) stop(line);
    over?.remove();
  };
}

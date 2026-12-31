/**
 * Draws what flowScore.ts says onto the lines that are awake: one clock for a layer, and none at all while its lines
 * rest. A line wakes by the marks its layer already gives it (is-hover, is-picked, is-sending, a chain …), watched here,
 * so no layer renders for it. A line that was woken by a value arriving finishes the pass it is on.
 *
 * The light is a few strokes of the line itself, each shorter and a little wider than the one under it, all of them
 * see-through: where they pile up, at its head, it is brightest, and it thins out to nothing behind with no step to be
 * seen. All of them wear the line's own tone.
 *
 * It plays nothing for a person who asked for less motion: the lines are lit and still there.
 */

import { walkOf } from "./pathWalk";
import { flowAt, loopOf, type FlowFrame, type Score } from "./flowScore";

const NS = "http://www.w3.org/2000/svg";
/** the light's strokes, from the longest: how much of its length each covers from the head back, and how wide it is */
const STROKES = Array.from({ length: 8 }, (_, i) => {
  const t = i / 7;
  return { share: (1 - t) ** 1.25 * 0.94 + 0.06, wide: 1.2 + 2 * t };
});

export interface FlowLayer {
  /** the lines awake now */
  awake: string;
  /** in a line: the path it runs */
  path: string;
  /** in a line: the group its light is drawn in. Without one it is drawn in a layer of its own over this one: the
   *  grid's lines rest under the sections, and through a section's paper the light was washed out */
  host?: string;
  score(line: SVGGElement): Score;
  /** how much wider it is drawn, so it is still seen from further off */
  scale?(): number;
  /** seconds into its loop a line starts at, so neighbours don't march in step */
  phase?(line: SVGGElement): number;
  /** seconds from one light to the next, for lines that go one after another whatever their lengths; else each its own */
  every?(line: SVGGElement): number | undefined;
  /** the camera has just moved or is far off: nothing is redrawn this frame */
  resting?(): boolean;
}

const less = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;

const el = <K extends keyof SVGElementTagNameMap>(name: K, cls: string) => {
  const e = document.createElementNS(NS, name);
  e.setAttribute("class", cls);
  return e;
};

/** one line's light, drawn into `host`; the design page draws a stopped moment with it too */
export function trainOn(host: SVGGElement, path: SVGPathElement, score: Score) {
  const g = el("g", "flow-train");
  g.setAttribute("aria-hidden", "true");
  const strokes = STROKES.map(({ share, wide }, i) => {
    const line = el("path", `flow-light${i === STROKES.length - 1 ? " is-tip" : ""}`);
    line.style.setProperty("--wide", wide.toFixed(2));
    return { share, line };
  });
  const ring = el("circle", "flow-landing");
  g.append(...strokes.map((s) => s.line), ring);
  host.append(g);
  let d = "";
  let length = 0;
  return {
    /** one whole turn of this line, seconds */
    loop: () => loopOf(score, length),
    draw(t: number, scale = 1): FlowFrame | null {
      const now = path.getAttribute("d") ?? "";
      if (now !== d) {
        d = now;
        const walk = walkOf(d);
        length = walk?.length ?? 0;
        for (const s of strokes) s.line.setAttribute("d", d);
        if (walk) {
          const end = walk.at(length);
          ring.setAttribute("cx", String(end.x));
          ring.setAttribute("cy", String(end.y));
        }
      }
      g.style.display = length ? "" : "none";
      if (!length) return null;
      const f = flowAt(score, t, length);
      const span = f.head - f.tail;
      const out = span > 0.5;
      g.style.setProperty("--flow-w", scale.toFixed(2));
      for (const { share, line } of strokes) {
        line.style.opacity = out ? f.glow.toFixed(3) : "0";
        if (!out) continue;
        const part = span * share;
        // by its offset, not a leading gap: a round cap on an empty dash draws a dot at the source
        line.setAttribute("stroke-dasharray", `${part.toFixed(1)} ${(length + part + 9).toFixed(1)}`);
        line.setAttribute("stroke-dashoffset", (part - f.head).toFixed(1));
      }
      ring.setAttribute("r", ((3 + 4.5 * f.landing) * scale).toFixed(2));
      ring.setAttribute("opacity", f.landing.toFixed(3));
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
  /** when it was let go of (the pointer left): the light goes out where it is, it isn't cut off */
  going?: number;
}
const GO_MS = 180;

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
      if (!line.isConnected || less?.matches) stop(line);
      else if (awake.has(line)) Object.assign(p, { sent: line.classList.contains("is-sending"), until: Infinity, going: undefined });
      else if (!p.sent) p.going ??= performance.now();
      else if (p.until === Infinity) {
        const loop = p.train.loop();
        p.until = Math.ceil((performance.now() - p.since) / 1000 / loop) * loop;
      }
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
      const left = p.going === undefined ? 1 : 1 - (now - p.going) / GO_MS;
      p.host.style.opacity = left < 1 ? left.toFixed(2) : "";
      if (t >= p.until || left <= 0) stop(line);
      else if (!rest && t >= 0) {
        const every = layer.every?.(line);
        p.train.draw(every ? Math.min(t % every, p.train.loop() - 0.001) : t, scale);
      }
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

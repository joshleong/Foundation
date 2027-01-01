/**
 * Something is on its way (DESIGN.md §5 Loading). A small figure of orbits, drawn from the words it stands over: the
 * same thing always waits under the same figure, and no two things share one. Each orbit carries a bead of its own
 * (a dot, a dash, an arrow) at its own pace. It shows only once a wait is long enough to notice, and a press spins it.
 * The words say what is being waited for; the figure never claims how far along it is, because nobody knows.
 *
 * On the Beta line it is the words alone, as they were.
 */
import { useEffect, useMemo, useRef } from "react";
import { FLOWFORM } from "../backend/line";
import { loadingFigure } from "./loadingFigure";
import "./loading.css";

export function Loading({ children, size = "medium" }: { children: string; size?: "small" | "medium" | "page" }) {
  const orbits = useMemo(() => loadingFigure(children), [children]);
  const svg = useRef<SVGSVGElement>(null);
  const turning = useRef<Animation[]>([]);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    turning.current = [...(svg.current?.querySelectorAll("[data-turn]") ?? [])].map((el, i) => {
      const o = orbits[i];
      const [a, b] = o.back ? [360, 0] : [0, 360];
      return el.animate([{ transform: `rotate(${a}deg)` }, { transform: `rotate(${b}deg)` }], { duration: o.seconds * 1000, iterations: Infinity, iterationStart: o.back ? 1 - o.from : o.from });
    });
    return () => turning.current.forEach((a) => a.cancel());
  }, [orbits]);
  if (FLOWFORM) return <>{children}</>;
  const flick = () => {
    const turns = turning.current;
    if (!turns.length) return;
    const start = performance.now();
    const slow = (t: number) => {
      const rate = 1 + 9 * Math.max(0, 1 - (t - start) / 1400) ** 2;
      turns.forEach((a) => a.updatePlaybackRate(rate));
      if (rate > 1) requestAnimationFrame(slow);
    };
    requestAnimationFrame(slow);
  };
  return (
    <span className={`loading is-${size}`} role="status">
      <svg ref={svg} viewBox="-50 -50 100 100" aria-hidden onPointerDown={flick}>
        {orbits.map((o, i) => (
          <g key={i} transform={`rotate(${o.tilt}) scale(1 ${o.flat})`}>
            <circle className={`loading-orbit${o.dotted ? " is-dotted" : ""}`} r={o.r} pathLength={o.dots} />
            <g data-turn transform={`rotate(${o.from * 360})`}>
              {o.bead === "dash" ? (
                <circle className={`loading-dash tone-${i}`} r={o.r} pathLength={100} />
              ) : o.bead === "dot" ? (
                <circle className={`loading-bead tone-${i}`} cx={o.r} r={3.4} />
              ) : (
                <path className={`loading-bead tone-${i}`} d={`M${o.r - 3.6} -3.2h7.2L${o.r} ${3.8}Z`} />
              )}
            </g>
          </g>
        ))}
      </svg>
      <span className="loading-words">{children}</span>
    </span>
  );
}

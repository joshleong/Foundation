/**
 * What moves in a chart (charts/process.ts): the line as it stands once it has settled, and Run, which plays it from empty
 * and goes round until it is stopped or leaves the view. It writes four paths a frame and renders nothing. A chart with
 * nothing to run has none of this.
 */

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { lineAt, type LineArt } from "../charts/process";
import { PlayGlyph, StopGlyph } from "../shell/glyphs";

export function ChartRun({ run, w, h, late, onOver }: { run: LineArt; w: number; h: number; late: boolean; /** the pointer is on the button, not on the plot */ onOver(): void }) {
  const [on, setOn] = useState(false);
  const art = useRef<SVGSVGElement>(null);
  // where it had got to, so a new size or an edited time carries on instead of starting again
  const turns = useRef(0);
  const rest = lineAt(run, run.settled);

  useEffect(() => {
    const el = art.current;
    if (!on || !el) return;
    const paths = [...el.querySelectorAll("path")];
    let raf = 0;
    let was = performance.now();
    const step = (now: number) => {
      turns.current += Math.min(100, now - was) / run.turn;
      was = now;
      const t = turns.current * run.every;
      const shapes = lineAt(run, t <= run.settled ? t : run.settled + ((t - run.settled) % run.every));
      shapes.forEach((s, i) => paths[i]?.setAttribute("d", s.d));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const io = new IntersectionObserver((seen) => seen.some((e) => !e.isIntersecting) && setOn(false));
    io.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      lineAt(run, run.settled).forEach((s, i) => paths[i]?.setAttribute("d", s.d));
    };
  }, [on, run]);

  return (
    <>
      <svg ref={art} className="chart-run-art" data-running={on || undefined} data-late={late || undefined} width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
        {rest.map((s, i) => (
          <path key={i} className={`is-${s.as}`} d={s.d} strokeWidth={s.width} opacity={s.opacity} style={{ "--tone": `var(--chart-${s.tone})` } as CSSProperties} />
        ))}
      </svg>
      <button
        type="button"
        className="chart-run"
        aria-pressed={on}
        data-tip={on ? "Stop: back to the line as it settles" : "Run it from an empty line"}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerEnter={onOver}
        onPointerMove={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onClick={() => {
          turns.current = 0;
          setOn((r) => !r);
        }}
      >
        {on ? <StopGlyph size={12} /> : <PlayGlyph size={12} />}
        {on ? "Stop" : "Run"}
      </button>
    </>
  );
}

/**
 * Data in motion (shell/flowScore.ts): the light that runs a line, how its length says how much there is, and how its
 * speed runs, on a clock that can be stopped at any moment. Played by the grid's own player, on made-up lines.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { playFlow, trainOn } from "../shell/flowPlayer";
import { flowAt, loopOf, type Amount, type Score } from "../shell/flowScore";
import { toneOf } from "../shell/ports";
import "../shell/flow.css";

const AMOUNTS: Array<{ word: string; amount: Amount }> = [
  { word: "Under ten", amount: 1 },
  { word: "Under a hundred", amount: 2 },
  { word: "More", amount: 3 },
];
const CURVES: Array<{ d: string; type: string; amount: Amount }> = [
  { d: "M60 40H300Q320 40 320 60V180Q320 200 340 200H800", type: "rows", amount: 3 },
  { d: "M60 120H200Q220 120 220 140V260Q220 280 240 280H520", type: "text", amount: 2 },
  { d: "M600 60H800", type: "image", amount: 1 },
  { d: "M620 280H700Q720 280 720 300V330Q720 350 740 350H800", type: "json", amount: 1 },
];
const scoreOfLine = (g: SVGGElement): Score => ({ amount: Number(g.dataset.amount) as Amount });
/** the longest turn on the stage: the clock runs over it */
const CLOCK_S = 3.7;

function Line({ d, type, amount }: { d: string; type: string; amount: Amount }) {
  return (
    <g className="flow-demo-line" data-type={type} data-amount={amount} style={{ ["--wire-tone" as string]: toneOf(type) }}>
      <path className="flow-demo-road" d={d} />
      <g className="flow-demo-host" />
    </g>
  );
}

/** lines that run by themselves, or stand at `at` seconds */
function Stage({ at, w, h, children }: { at: number | null; w: number; h: number; children: React.ReactNode }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const el = svg.current!;
    const lines = [...el.querySelectorAll<SVGGElement>(".flow-demo-line")];
    if (at === null) return playFlow(el, { awake: ".flow-demo-line", path: ".flow-demo-road", host: ".flow-demo-host", score: scoreOfLine, phase: (g) => lines.indexOf(g) * 0.35 });
    const trains = lines.map((g) => trainOn(g.querySelector(".flow-demo-host")!, g.querySelector(".flow-demo-road")!, scoreOfLine(g)));
    trains.forEach((t) => t.draw(at));
    return () => trains.forEach((t) => t.remove());
  }, [at]);
  return (
    <svg ref={svg} width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      {children}
    </svg>
  );
}

/** where the head and the tail are over one turn: the gap between the two lines is the light's length */
function Curve({ at }: { at: number | null }) {
  const [w, h] = [250, 96];
  const paths = useMemo(() => {
    const score: Score = { amount: 2 };
    const loop = loopOf(score, 600);
    const points = Array.from({ length: 80 }, (_, i) => ({ x: (i / 79) * w, f: flowAt(score, (i / 79) * loop * 0.999, 600) }));
    const line = (pick: "head" | "tail") => points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${(h - 6 - (p.f[pick] / 600) * (h - 12)).toFixed(1)}`).join("");
    return { head: line("head"), tail: line("tail"), loop };
  }, []);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="How far the head and the tail are, over one turn">
      <path className="flow-demo-road" d={`M0 ${h - 6}H${w}`} />
      <path className="flow-demo-curve is-tail" d={paths.tail} />
      <path className="flow-demo-curve" d={paths.head} />
      {at !== null && at < paths.loop && <path className="flow-demo-road" d={`M${(at / paths.loop) * w} 0V${h}`} />}
    </svg>
  );
}

export function FlowMotionSpecimen() {
  const [at, setAt] = useState<number | null>(null);
  return (
    <div className="flow-demo" data-design-flow-motion>
      <div className="flow-demo-stage">
        <Stage at={at} w={860} h={390}>
          {CURVES.map((c) => (
            <Line key={c.d} {...c} />
          ))}
        </Stage>
      </div>
      <div className="flow-demo-kinds">
        {AMOUNTS.map((k) => (
          <figure key={k.word}>
            <Stage at={at} w={250} h={40}>
              <Line d="M10 20H240" type="rows" amount={k.amount} />
            </Stage>
            <figcaption>{k.word}</figcaption>
          </figure>
        ))}
        <figure>
          <Curve at={at} />
          <figcaption>Its head, and its tail behind it</figcaption>
        </figure>
      </div>
      <label className="flow-demo-clock">
        <span>{at === null ? "Running" : `Stopped at ${at.toFixed(2)} s`}</span>
        <input type="range" min={0} max={CLOCK_S} step={0.01} value={at ?? 0} onChange={(e) => setAt(Number(e.target.value))} aria-label="Stop the light at a moment" />
        <button type="button" className="f-pill" onClick={() => setAt(null)} disabled={at === null}>
          Run
        </button>
      </label>
    </div>
  );
}

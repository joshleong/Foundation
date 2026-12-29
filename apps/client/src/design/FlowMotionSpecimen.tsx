/**
 * Data in motion (shell/flowScore.ts): what each kind of data rides as, how much of it there is, and the whole pass on a
 * clock that can be stopped at any moment. Played by the grid's own player, on made-up lines.
 */

import { useEffect, useRef, useState } from "react";
import { playFlow, trainOn } from "../shell/flowPlayer";
import { LOOP_S, type Amount, type Score } from "../shell/flowScore";
import { toneOf } from "../shell/ports";
import { vehicleOf } from "../neuron/vehicles";
import "../shell/flow.css";

const KINDS = [
  { type: "rows", word: "Rows", amount: 3 },
  { type: "text", word: "Words", amount: 2 },
  { type: "image", word: "A picture or file", amount: 1 },
  { type: "number", word: "A number", amount: 1 },
  { type: "json", word: "A record", amount: 1 },
  { type: "bom", word: "A system's word", amount: 2 },
] as const;
const CURVES: Array<{ d: string; type: string; amount: Amount }> = [
  { d: "M60 -10C40 120 130 190 230 240S390 370 400 470", type: "image", amount: 2 },
  { d: "M560 470C590 340 650 210 800 130", type: "rows", amount: 3 },
  { d: "M330 -10C330 130 270 300 -10 340", type: "text", amount: 3 },
  { d: "M900 350C740 370 560 350 470 180", type: "json", amount: 1 },
];
const scoreOfLine = (g: SVGGElement): Score => ({ kind: vehicleOf(g.dataset.type), amount: Number(g.dataset.amount) as Amount });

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

export function FlowMotionSpecimen() {
  const [at, setAt] = useState<number | null>(null);
  return (
    <div className="flow-demo" data-design-flow-motion>
      <div className="flow-demo-stage">
        <Stage at={at} w={860} h={460}>
          {CURVES.map((c) => (
            <Line key={c.d} {...c} />
          ))}
        </Stage>
      </div>
      <div className="flow-demo-kinds">
        {KINDS.map((k) => (
          <figure key={k.type}>
            <Stage at={at} w={250} h={40}>
              <Line d="M10 20H240" type={k.type} amount={k.amount} />
            </Stage>
            <figcaption>{k.word}</figcaption>
          </figure>
        ))}
      </div>
      <label className="flow-demo-clock">
        <span>{at === null ? "Running" : `Stopped at ${at.toFixed(2)} s`}</span>
        <input type="range" min={0} max={LOOP_S} step={0.01} value={at ?? 0} onChange={(e) => setAt(Number(e.target.value))} aria-label="Stop the pass at a moment" />
        <button type="button" className="f-pill" onClick={() => setAt(null)} disabled={at === null}>
          Run
        </button>
      </label>
    </div>
  );
}

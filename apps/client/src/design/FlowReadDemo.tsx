/** #/design: a line's answer as a figure, a logic node one cell high, and a picked card's whole chain. The live classes, made-up numbers. */

import type { CSSProperties } from "react";
import { nodeParams } from "@foundation/protocol";
import { NodeFace } from "../panels/NodeView";
import { readingPx } from "../components/noteReading";

const READINGS: [name: string, text: string, w: number, h: number][] = [["Stations over the pace", "2", 176, 120], ["Slowest step", "118 s", 272, 136], ["Left to spend", "$1,250,000", 368, 176], ["Fits by Friday", "yes", 176, 80]];
const card = (w: number, h: number): CSSProperties => ({ width: w, height: h, background: "var(--color-raise)", borderRadius: "var(--radius-card)", boxShadow: "var(--shadow-sheet)", overflow: "hidden" });
const state = { status: "ok" as const, why: "2 of 8 rows pass", fired: 3, at: 0 };

export function FlowReadDemo() {
  return (
    <div data-flow-read style={{ display: "grid", gap: "var(--space-6)" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "end", gap: "var(--space-5)" }}>
        {READINGS.map(([name, text, w, h]) => (
          <div key={name}>
            <div className="effect-label">{name}</div>
            <div style={card(w, h)}>
              <div className="note-inner" data-reading style={{ height: "100%", ["--reading" as string]: `${readingPx(text, w, h)}px` }}>
                <div className="note-rendered">
                  <p>{text}</p>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-5)" }}>
        {([["filter", { where: "Seconds > 104" }], ["count", { of: "rows" }], ["template", { text: "{Station}: {Seconds} s" }]] as const).map(([op, params]) => (
          <div key={op} data-low-node={op} style={card(272, 48)}>
            <div className="node-room">
              <NodeFace logic={{ op, params: nodeParams(op, params) }} state={state} onLogic={() => {}} />
            </div>
          </div>
        ))}
      </div>
      <svg viewBox="0 0 860 70" width="100%" style={{ maxWidth: 860 }} aria-label="A picked card at the right, and the four lines its answer came down">
        {[4, 3, 2, 1].map((step, i) => {
          const x = 20 + i * 210;
          return (
            <g key={step} className={`pipe is-live${step === 1 ? " is-picked" : ""}`} data-chain={step > 1 ? step : undefined} style={{ ["--wire-tone" as string]: "var(--color-pulse)" }}>
              <path className="pipe-lane" d={`M${x} 28H${x + 190}`} />
              <path className="pipe-wire" d={`M${x} 28H${x + 190}`} />
              <path className="pipe-pulse" pathLength={100} d={`M${x} 28H${x + 190}`} />
              <text className="chart-tick" x={x} y={58} fontSize={12} fill="var(--color-mist)">
                {step === 1 ? "into the picked card" : `${step - 1} ${step === 2 ? "card" : "cards"} back`}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * The subject at the centre, in small (plan.ts lays it out): a section's cards where they stand, each its own face, the
 * wires between them, and a gate in either edge for every road from outside, carried on to the very card it feeds or
 * leaves. Pressing a card moves the view to it. A grid is its sections.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { playFlow } from "../shell/flowPlayer";
import { amountOf, type Amount } from "../shell/flowScore";
import { peek } from "../shell/flowPeek";
import { inTone, toneOf } from "../shell/ports";
import { CardFace } from "./CardFace";
import type { NeuronModel, NeuronSubject } from "./model";
import { planGates, planLayout, planWire } from "./plan";
import { vehicleOf, type Vehicle } from "./vehicles";

const MAX_H = 420;
/** a card drawn smaller than this has room for its name only, then only its mark */
const FACE = { w: 84, h: 62 };
const NAME = { w: 44, h: 18 };

export function NeuronPlan({ model: m, glyph, hot, sending, onSubject }: { model: NeuronModel; glyph: (kind: string) => string; hot: string | null; sending: ReadonlySet<string>; onSubject?: (s: NeuronSubject) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setW(el.clientWidth);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const lanes = useMemo(() => [...m.inputs, ...m.outputs], [m]);
  const laid = useMemo(() => {
    const { h, at } = planLayout(m.plan.map((i) => ({ id: i.end.id, rect: i.rect })), m.wires, { w, maxH: MAX_H });
    return { h, at, gates: planGates(lanes.map((l) => ({ id: `${l.dir}:${l.id}`, side: l.dir, item: l.inner.id })), at, { w, h }) };
  }, [m, lanes, w]);
  useEffect(() => {
    if (!svg.current) return;
    return playFlow(svg.current, {
      awake: ".plan-wire.is-live:is(.is-sending, .is-hot)",
      path: ".plan-wire-line",
      host: ".plan-wire-traffic",
      score: (g) => ({ kind: g.dataset.vehicle as Vehicle, amount: (Number(g.dataset.amount) || null) as Amount | null }),
      scale: () => 0.72,
    });
  }, []);
  /** the card the pointed-at road belongs to */
  const lit = hot ? lanes.find((l) => `${l.dir}:${l.id}` === hot)?.inner.id : undefined;
  const line = (id: string, d: string, type: string, value: unknown, cls: string, says?: string, gate?: React.ReactNode) => (
    <g
      key={id}
      className={`plan-wire ${cls}${value === undefined ? "" : " is-live"}${sending.has(id) ? " is-sending" : ""}${hot === id ? " is-hot" : ""}`}
      style={inTone(toneOf(type))}
      data-plan-wire={id}
      data-vehicle={vehicleOf(type)}
      data-amount={amountOf(value) ?? undefined}
    >
      <path className="plan-wire-line" d={d} />
      <g className="plan-wire-traffic" />
      {gate}
      {says && (
        <path className="plan-wire-hit" d={d}>
          <title>{says}</title>
        </path>
      )}
    </g>
  );
  const nameOf = (id: string) => m.plan.find((i) => i.end.id === id)?.end.name ?? "";
  return (
    <div ref={box} className="neuron-plan" data-neuron-plan={m.plan.length}>
      <svg ref={svg} className="neuron-plan-wires" height={laid.h} aria-hidden>
        {m.wires.map((l) => {
          const a = laid.at.get(l.from);
          const b = laid.at.get(l.to);
          return a && b ? line(l.id, planWire(a, b), l.type, l.value, "is-inner", `${nameOf(l.from)} → ${nameOf(l.to)}${l.label ? ` · ${l.label}` : ""}: ${l.value === undefined ? "nothing on it yet" : peek(l.value)}`) : null;
        })}
        {/* each with its gate in the edge: the stage's roads are carried to these (NeuronFrame draw) */}
        {lanes.map((l) => {
          const id = `${l.dir}:${l.id}`;
          const g = laid.gates.get(id);
          return g ? line(id, g.d, l.type, l.value, "is-gate", undefined, <circle className="neuron-gate" cx={l.dir === "in" ? 0 : w} cy={g.y} r={4.5} data-neuron-gate={id} />) : null;
        })}
      </svg>
      <ul aria-label="What's in it">
        {m.plan.map(({ end }) => {
          const r = laid.at.get(end.id);
          if (!r) return null;
          const section = end.kind === "section";
          const face = !section && r.w >= FACE.w && r.h >= FACE.h ? m.face(end.id) : undefined;
          const named = r.w >= NAME.w && r.h >= NAME.h;
          return (
            <li key={end.id} style={{ left: r.x, top: r.y, width: r.w, height: r.h }}>
              <button
                type="button"
                className={`plan-card${lit === end.id ? " is-lit" : ""}${section ? " is-section" : ""}`}
                onClick={() => onSubject?.(section ? { kind: "section", id: end.id } : { kind: "card", id: end.id })}
                aria-label={`The neuron view of ${end.name}`}
                data-tip={end.name}
                {...(section ? { "data-neuron-section": end.id } : { "data-neuron-card": end.id })}
              >
                <span className="plan-card-head">
                  <i className="neuron-glyph" aria-hidden>
                    {glyph(end.kind)}
                  </i>
                  {named && <b>{end.name}</b>}
                </span>
                {face && <CardFace face={face} />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * What flows into a section and out of it, on its ribbon (2026-12-27, Josh: "a larger representation of in and out"): the
 * neuron view's mark drawn from the section itself, one lane for each wire that crosses its edge (four a side at most),
 * in the colour that wire has on the grid. A side with none is one faint open lane. A press opens the neuron view.
 */

import { useMemo, useRef, useSyncExternalStore } from "react";
import { toneOf } from "../shell/ports";
import { getState, subscribe } from "../state/store";
import { NeuronGlyph } from "./NeuronGlyph";
import { buildNeuron, type NeuronLane } from "./model";
import { openNeuron } from "./open";
import { snapshot } from "./snapshot";

export interface SectionFlow {
  into: Pick<NeuronLane, "id" | "type" | "outer">[];
  out: Pick<NeuronLane, "id" | "type" | "outer">[];
  /** wires between its own cards */
  inside: number;
}
const NONE: SectionFlow = { into: [], out: [], inside: 0 };
const never = () => () => {};

/** read only while `live` (the ribbon is out); put away, it keeps what it last showed */
function useSectionFlow(sectionId: string, live: boolean): SectionFlow {
  const st = useSyncExternalStore(live ? subscribe : never, getState);
  const last = useRef(NONE);
  // the maps a wire's ends are found in: each keeps its identity until something in it changes
  const seen = [st.links, st.allSections, st.tables, st.maps, st.notes, st.media, st.panels];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => {
    if (!live) return last.current;
    const m = buildNeuron(snapshot(), { kind: "section", id: sectionId });
    return (last.current = { into: m.inputs, out: m.outputs, inside: m.inside });
  }, [live, sectionId, ...(live ? seen : seen.map(() => null))]);
}

export function flowWords({ into, out, inside }: SectionFlow): string {
  if (into.length || out.length) return `${into.length} in, ${out.length} out`;
  return inside ? `${inside} inside` : "Nothing wired";
}
const names = (lanes: SectionFlow["into"]) => [...new Set(lanes.map((l) => l.outer.name))].slice(0, 3).join(", ");
function flowTip(name: string, f: SectionFlow) {
  const said = [f.into.length ? `From ${names(f.into)}` : "", f.out.length ? `to ${names(f.out)}` : ""].filter(Boolean).join(", ");
  return said ? `${said}. Press for ${name}'s neuron view` : `Neuron view: what flows into and out of ${name}, and what it could give`;
}

/** the picture, 104 by 52: the section in the middle, a card at the far end of each lane */
const W = 104, H = 52, MID = H / 2, LANES = 4;
const lanesAt = (n: number) => Array.from({ length: n }, (_, i) => MID + (i - (n - 1) / 2) * 14);
export function FlowPicture({ into, out }: Pick<SectionFlow, "into" | "out">) {
  const side = (lanes: SectionFlow["into"], dir: "in" | "out") => {
    const shown = lanes.slice(0, LANES);
    const x = dir === "in" ? 6 : W - 6;
    const s = dir === "in" ? 1 : -1;
    const lane = (y: number) => `M${x + s * 4} ${y}C${x + s * 22} ${y} ${W / 2 - s * 28} ${MID} ${W / 2 - s * 12} ${MID}`;
    if (!shown.length)
      return (
        <g className="flow-open">
          <path d={lane(MID)} />
          <rect x={x - 3.5} y={MID - 3.5} width="7" height="7" rx="1.5" />
        </g>
      );
    return shown.map((l, i) => {
      const y = lanesAt(shown.length)[i];
      return (
        <g key={l.id} color={toneOf(l.type)}>
          <path className={`flow-lane neuron-${dir}`} d={lane(y)} />
          <rect className="flow-card" x={x - 4} y={y - 4} width="8" height="8" rx="2" />
        </g>
      );
    });
  };
  return (
    <svg className="flow-picture neuron-mark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden data-flow-in={into.length} data-flow-out={out.length}>
      {side(into, "in")}
      {side(out, "out")}
      <circle className="neuron-ring" cx={W / 2} cy={MID} r="10.5" strokeWidth="1" opacity="0.35" />
      <circle className="neuron-body" cx={W / 2} cy={MID} r="5.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** the tile as drawn (also on #/design, which has no grid) */
export function SectionFlowsView({ name, flow, onPress }: { name: string; flow: SectionFlow; onPress?: () => void }) {
  const tip = flowTip(name, flow);
  return (
    <button type="button" className="sec-agents-chip sec-neuron-chip sec-tile" data-tip={tip} aria-label={`Neuron view of ${name}: ${flowWords(flow)}`} data-sec-neuron onClick={onPress}>
      <span className="sec-tile-art">
        <FlowPicture {...flow} />
      </span>
      <span className="sec-tile-mark"><NeuronGlyph size={18} /></span>
      <span className="sec-tile-words">
        <b>In · out</b>
        <small>{flowWords(flow)}</small>
      </span>
    </button>
  );
}

export function SectionFlows({ sectionId, sectionName, live }: { sectionId: string; sectionName: string; live: boolean }) {
  return <SectionFlowsView name={sectionName} flow={useSectionFlow(sectionId, live)} onPress={() => openNeuron({ kind: "section", id: sectionId })} />;
}

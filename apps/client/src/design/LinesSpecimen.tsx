/**
 * The data lines of one section, drawn by the grid's own plan (shell/linePlan.ts): a table feeding two charts, a stack
 * feeding one table, a chart over its table, a chart far across, cards in between and two that touch. A card under
 * the pointer lights its lines, as on the grid.
 */

import { useMemo, useState } from "react";
import { planLines, type PlanLine } from "../shell/linePlan";
import { PipeRest } from "../shell/PipeParts";
import { polyline, type Rect } from "../shell/wireGeometry";

const CARDS: Record<string, Rect & { name: string }> = {
  hours: { name: "Hours", x: 24, y: 44, w: 150, h: 104 },
  peak: { name: "Evening peak", x: 222, y: 44, w: 190, h: 124 },
  storage: { name: "Storage", x: 460, y: 44, w: 190, h: 124 },
  a: { name: "Site A", x: 24, y: 208, w: 150, h: 84 },
  b: { name: "Site B", x: 24, y: 308, w: 150, h: 84 },
  c: { name: "Site C", x: 24, y: 408, w: 150, h: 84 },
  note: { name: "A note", x: 222, y: 224, w: 110, h: 84 },
  all: { name: "All sites", x: 392, y: 350, w: 150, h: 100 },
  sum: { name: "All sites, drawn", x: 392, y: 208, w: 190, h: 112 },
  far: { name: "Site C, drawn", x: 700, y: 380, w: 170, h: 112 },
  plan: { name: "Plan", x: 700, y: 44, w: 170, h: 84 },
  drawn: { name: "Plan, drawn", x: 700, y: 132, w: 170, h: 112 },
};
/** a chart that reads a table is blue, a table a formula reads is green */
const LINES: Array<[from: string, to: string, tone: string]> = [
  ["hours", "peak", "pulse"],
  ["hours", "storage", "pulse"],
  ["a", "all", "wire-formula"],
  ["b", "all", "wire-formula"],
  ["c", "all", "wire-formula"],
  ["all", "sum", "pulse"],
  ["c", "far", "pulse"],
  ["plan", "drawn", "pulse"],
];

function Scene({ name, lit, note }: { name: string; lit: string | null; note: string }) {
  const [over, setOver] = useState<string | null>(null);
  const roads = useMemo(() => {
    const lines: PlanLine[] = LINES.map(([from, to]) => ({ id: `${name}-${from}-${to}`, from: { card: from, rect: CARDS[from] }, to: { card: to, rect: CARDS[to] } }));
    return planLines({ lines, cards: Object.values(CARDS), bounds: { x: 0, y: 28, w: 894, h: 492 } });
  }, [name]);
  const on = over ?? lit;
  const pipes = LINES.map(([from, to, tone]) => ({ id: `${name}-${from}-${to}`, tone, road: roads.get(`${name}-${from}-${to}`)!, up: on === from || on === to }));
  return (
    <figure className="design-lines" data-design-lines={name}>
      <div className="design-lines-section">
        <svg width="894" height="520" viewBox="0 0 894 520">
          {/* the lit ones last, over the rest */}
          {[...pipes].sort((a, b) => Number(a.up) - Number(b.up)).map(({ id, tone, road, up }) => {
            const d = polyline(road.pts);
            return (
              <g key={id} className={`pipe is-live${up ? " is-hover" : ""}`} data-line={id} style={{ ["--wire-tone" as string]: `var(--color-${tone})` }}>
                <g className="pipe-body">
                  <PipeRest id={id} own={road} d={polyline(road.own)} />
                  <path className="pipe-lane" d={d} />
                  <path className="pipe-wire" d={d} />
                  <path className="pipe-pulse" pathLength={100} d={d} />
                </g>
                {[road.pts[0], road.pts[road.pts.length - 1]].map((p, i) => (
                  <circle key={i} className="pipe-end" cx={p.x} cy={p.y} />
                ))}
              </g>
            );
          })}
        </svg>
        {Object.entries(CARDS).map(([id, r]) => (
          <div key={id} className="design-channel-card" style={{ left: r.x, top: r.y, width: r.w, height: r.h }} onPointerEnter={() => setOver(id)} onPointerLeave={() => setOver(null)}>
            <b>{r.name}</b>
          </div>
        ))}
        <span className="design-lines-title">Energy</span>
      </div>
      <figcaption>{note}</figcaption>
    </figure>
  );
}

export function LinesSpecimen() {
  return (
    <div className="design-lines-row">
      <Scene name="rest" lit={null} note="At rest: thin, there at both ends and nearly gone between. Point at a card." />
      <Scene name="lit" lit="hours" note="The pointer on Hours: its own lines come up, the rest stay as they were." />
    </div>
  );
}

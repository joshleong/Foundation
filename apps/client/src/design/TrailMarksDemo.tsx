/**
 * `#/design` → Trail on the grid: a card at each of the four ages, three agents on one card (and a fourth, "+1"), one
 * run's path through four cards, numbered in the order it took them, and a margin note closed and open. Drawn with
 * the grid's own CardTrailView and path classes; nothing here reads the server.
 */

import type { TrailMark } from "@foundation/protocol";
import type { NoteMeta } from "../state/store";
import { CardTrailView } from "../shell/TrailMarks";
import { trailState } from "../shell/trailStore";

const MIN = 60_000;

function mark(card: string, agent: string, crew: number, act: TrailMark["act"], ago: number, extra: Partial<TrailMark> = {}): TrailMark {
  return { card, section: "demo", agent, crew, act, at: trailState().now - ago, run: `crew_${agent.toLowerCase()}`, ...extra };
}

const note = (id: string, about: string, by: string, text: string): NoteMeta => ({ id, sectionId: "demo", name: text.slice(0, 30), x: 0, y: 0, float: false, bornAt: 0, w: 280, h: 160, text, about, createdBy: by });

function Card({ title, lines, children, w = 220 }: { title: string; lines: string; children?: React.ReactNode; w?: number }) {
  return (
    <div className="frame-card trail-demo-card" style={{ width: w }}>
      {children}
      <div className="trail-demo-title">{title}</div>
      <div className="trail-demo-lines">{lines}</div>
    </div>
  );
}

export function TrailMarksDemo() {
  const ages: Array<[string, number]> = [
    ["Just now", 2 * MIN],
    ["40 min ago", 40 * MIN],
    ["6 hours ago", 6 * 60 * MIN],
    ["3 days ago", 3 * 24 * 60 * MIN],
  ];
  return (
    <div className="trail-demo" data-trail-demo>
      <div className="trail-demo-row" data-trail-demo-ages>
        {ages.map(([label, ago], i) => (
          <div key={label} className="trail-demo-cell">
            <Card title="Plan" lines="Dates, owners and the next step.">
              <CardTrailView marks={[mark(`age${i}`, "Wren", 0, "write", ago, { what: "changed a card" })]} />
            </Card>
            <div className="trail-demo-label">{label}</div>
          </div>
        ))}
      </div>

      <div className="trail-demo-row">
        <div className="trail-demo-cell" data-trail-demo-many>
          <Card title="Brief" lines="What the customer asked for.">
            <CardTrailView
              marks={[mark("many", "Wren", 0, "read", 3 * MIN), mark("many", "Kestrel", 2, "write", 8 * MIN, { what: "changed a card" }), mark("many", "Basalt", 3, "made", 20 * MIN, { what: "added a note" }), mark("many", "Heron", 1, "read", 50 * MIN)]}
            />
          </Card>
          <div className="trail-demo-label">Four agents on one card: an eye (read, dashed), a pen (changed), a spark (made, filled); then +1</div>
        </div>
        <div className="trail-demo-cell" data-trail-demo-notes>
          <Card title="Plan" lines="Dates, owners and the next step." w={240}>
            <CardTrailView marks={[mark("n1", "Wren", 0, "write", 4 * MIN, { what: "changed a card" })]} notes={[note("mn1", "n1", "Wren", "I rewrote this from the brief; the dates are unchanged.")]} />
          </Card>
          <div className="trail-demo-label">A margin note, closed</div>
        </div>
        <div className="trail-demo-cell trail-demo-open">
          <Card title="Plan" lines="Dates, owners and the next step." w={240}>
            <CardTrailView marks={[mark("n2", "Wren", 0, "write", 4 * MIN, { what: "changed a card" })]} notes={[note("mn2", "n2", "Wren", "I rewrote this from the brief; the dates are unchanged.")]} openNote="mn2" />
          </Card>
          <div className="trail-demo-label">…and open: Keep as a note puts it in the flow</div>
        </div>
      </div>

      <div className="trail-demo-path" data-trail-demo-path style={{ ["--trail-tone" as string]: "var(--color-crew-2)" }}>
        {[
          [0, 0, "Brief", "read"],
          [260, 40, "Plan", "write"],
          [520, 0, "Budget", "read"],
          [780, 60, "Follow-ups", "made"],
        ].map(([x, y, t, act], i) => (
          <div key={String(t)} className="trail-demo-abs" style={{ left: Number(x) + 40, top: Number(y) + 16 }}>
            <Card title={String(t)} lines="One run's step.">
              <CardTrailView marks={[mark(`p${i}`, "Basalt", 2, act as TrailMark["act"], (12 - i * 3) * MIN)]} />
            </Card>
          </div>
        ))}
        <svg className="trail-path" width={1100} height={260} aria-label="Basalt's steps in one run, in the order it took them: 4">
          <path className="trail-path-line" d="M54 16L314 56L574 16L834 76" />
          {[
            [54, 16],
            [314, 56],
            [574, 16],
            [834, 76],
          ].map(([x, y], i) => (
            <g key={i} className="trail-path-stop" transform={`translate(${x} ${y})`}>
              <circle r={10} />
              <text dy="0.35em">{i + 1}</text>
            </g>
          ))}
        </svg>
        <div className="trail-demo-label trail-demo-path-label">One run's path: the order of its steps, numbered, no arrows (an order, not a cause). Esc or a press elsewhere clears it</div>
      </div>
    </div>
  );
}

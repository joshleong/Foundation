/**
 * `#/design` → Margin notes: a drawing with notes on parts of it, words of every length, a card with no room, and the
 * same card as it is at 60 % and far out. Placed by the grid's own rules (lib/marginNotes.ts) and drawn by its own
 * component; the drawing and every word on it are made up.
 */

import { useState } from "react";
import type { PlacedDoc } from "@foundation/protocol";
import { Seats, standersOf, type Rect } from "../lib/marginNotes";
import type { NoteMeta } from "../state/store";
import { lendPlaced } from "../shell/CardNotes";
import { CardTrailView } from "../shell/TrailMarks";

const HOUR = 3600_000;
const note = (id: string, about: string, text: string, more: Partial<NoteMeta> = {}): NoteMeta => ({ id, sectionId: "demo", name: text.slice(0, 30), x: 0, y: 0, float: false, bornAt: Number(id.replace(/\D/g, "")) || 0, w: 280, h: 160, text, about, beside: "auto", ...more });

/** cards at their places on a sheet, their notes seated among them */
function Sheet({ cards, notes, w, h, label, scale = 1, grow = 0, far, children }: { cards: Record<string, Rect>; notes: NoteMeta[]; w: number; h: number; label: string; scale?: number; grow?: 0 | 1 | 2; far?: number; children: (id: string) => React.ReactNode }) {
  const seats = new Seats({ x: 0, y: 0, w, h });
  for (const [id, r] of Object.entries(cards)) seats.card(id, r);
  for (const list of standersOf(notes).values()) for (const n of list) seats.seat(n);
  const stands = seats.stands();
  return (
    <figure className="mn-demo" data-mn-demo={label} data-far={far ? "1" : undefined} style={{ width: w * scale, ...(far ? { ["--far-k" as string]: far } : {}) }}>
      <div style={{ height: h * scale }}>
        <div className="mn-demo-sheet" data-demo-grow={grow} style={{ width: w, height: h, transform: `scale(${scale})` }}>
          {Object.entries(cards).map(([id, r]) => (
            <div key={id} className="frame-card" style={{ position: "absolute", left: r.x, top: r.y, width: r.w, height: r.h }}>
              <CardTrailView card={id} marks={[]} notes={notes.filter((n) => n.about === id)} stands={stands.get(id)} />
              {children(id)}
            </div>
          ))}
        </div>
      </div>
      <figcaption className="trail-demo-label">{label}</figcaption>
    </figure>
  );
}

/** a made-up bracket: a plate with two holes and a slot, on its centre lines, with its dimensions */
function Drawing() {
  return (
    <svg className="mn-demo-drawing" viewBox="0 0 480 340" aria-hidden>
      <path className="is-part" d="M96 70h288a18 18 0 0 1 18 18v150a18 18 0 0 1-18 18H250l-28 34h-84l-28-34H96a18 18 0 0 1-18-18V88a18 18 0 0 1 18-18z" />
      <circle className="is-part" cx="142" cy="132" r="26" />
      <circle className="is-thin" cx="142" cy="132" r="36" />
      <circle className="is-part" cx="338" cy="132" r="26" />
      <circle className="is-thin" cx="338" cy="132" r="36" />
      <rect className="is-part" x="190" y="186" width="100" height="28" rx="14" />
      <path className="is-axis" d="M142 82v100M92 132h100M338 82v100M288 132h100M240 172v56M176 200h128" />
      <path className="is-dim" d="M78 34v28M402 34v28M78 42h324M84 39l-6 3 6 3M396 39l6 3-6 3" />
      <text x="240" y="36">324.0</text>
    </svg>
  );
}
function Bars() {
  const v = [38, 46, 41, 58, 64, 60, 79, 88, 72, 94, 108, 121];
  return (
    <svg className="mn-demo-drawing" viewBox="0 0 368 176" aria-hidden>
      {v.map((n, i) => (
        <rect key={i} className={i === 8 ? "is-one" : "is-bar"} x={24 + i * 27.5} y={150 - n} width="17" height={n} rx="1.5" />
      ))}
      <path className="is-thin" d="M20 150.5h332" />
    </svg>
  );
}

const DRAWING = [
  note("d1", "drawing", "Ream both bores after welding, not before. The plate pulls about 0.2 mm across the pair.", { createdBy: "Wren", at: { x: 0.704, y: 0.388 } }),
  note("d2", "drawing", "Could this slot be the same width as the one on the side plate? One cutter then does both.", { at: { x: 0.604, y: 0.588 } }),
  note("d3", "drawing", "Six millimetres here is enough. I checked it at twice the load.", { createdBy: "Kestrel", beside: "left", at: { x: 0.163, y: 0.72 } }),
];

export function MarginNotesDemo() {
  useState(() => {
    const at = Date.now() - 5 * HOUR;
    const by = (name: string): PlacedDoc => ({ by: `u_${name}`, name, at });
    lendPlaced({ d2: by("Ada Rowe"), t2: by("Ben Okafor"), t4: by("Ada Rowe"), p2: by("Ben Okafor") });
  });
  const drawing = { drawing: { x: 330, y: 24, w: 480, h: 340 } };
  return (
    <div className="mn-demos" data-margin-demo>
      <Sheet cards={drawing} notes={DRAWING} w={1130} h={392} label="A drawing: three notes, each on the part it is about">
        {() => <Drawing />}
      </Sheet>
      <div className="mn-demo-row">
        <Sheet
          cards={{ chart: { x: 20, y: 20, w: 368, h: 176 } }}
          notes={[note("t1", "chart", "September is short by nine days: the line was down for the new press, so read it with October.", { createdBy: "Wren", beside: "below", at: { x: 0.69, y: 0.5 } })]}
          w={440}
          h={400}
          label="Under a chart, on one bar"
        >
          {() => <Bars />}
        </Sheet>
        <Sheet
          cards={{ plan: { x: 20, y: 20, w: 240, h: 330 } }}
          notes={[
            note("t2", "plan", "Dates agreed on Friday.", { beside: "right" }),
            note("t3", "plan", "I kept the two long lead items at the top because everything after them waits. If the casting comes from the second supplier the order holds, but the machining moves by a week and the paint with it, so ask before you book either of them for the first half of the month.", { createdBy: "Heron", beside: "right" }),
          ]}
          w={580}
          h={470}
          label="A few words; and more than forty, where the rest is read by pressing it"
        >
          {() => <Words title="Plan" />}
        </Sheet>
      </div>
      <div className="mn-demo-row">
        <Sheet
          cards={{ a: { x: 20, y: 20, w: 240, h: 150 }, tight: { x: 276, y: 20, w: 240, h: 150 }, c: { x: 532, y: 20, w: 240, h: 150 } }}
          notes={[note("p1", "tight", "Checked against the drawing.", { createdBy: "Wren" }), note("p2", "tight", "Thanks, that was the one I was unsure of.")]}
          w={792}
          h={200}
          label="No room on any side: they wait in the card's pill, and nothing is covered"
        >
          {(id) => <Words title={id === "tight" ? "Inspection" : id === "a" ? "Brief" : "Follow-ups"} />}
        </Sheet>
      </div>
      <div className="mn-demo-row">
        <Sheet cards={drawing} notes={DRAWING} w={1130} h={392} scale={0.6} grow={2} label="At 60 %: the words larger, in the same room">
          {() => <Drawing />}
        </Sheet>
        <Sheet cards={drawing} notes={DRAWING} w={1130} h={392} scale={0.35} grow={2} far={2.5} label="Far out: a dot on the card's edge">
          {() => <Drawing />}
        </Sheet>
      </div>
    </div>
  );
}

function Words({ title }: { title: string }) {
  return (
    <>
      <div className="trail-demo-title mn-demo-title">{title}</div>
      <div className="trail-demo-lines mn-demo-lines">Dates, owners and the next step.</div>
    </>
  );
}

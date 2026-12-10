/**
 * `#/design` → Trail on the grid: a card at each of the four ages, three agents on one card (and a fourth, "+1"), one
 * run's path through four cards, numbered in the order it took them, and a margin note closed and open. Drawn with
 * the grid's own CardTrailView and path classes; nothing here reads the server.
 */

import type { TrailMark } from "@foundation/protocol";
import type { NoteMeta } from "../state/store";
import { CardTrailView } from "../shell/TrailMarks";
import { trailState } from "../shell/trailStore";
import { useEffect, useState } from "react";
import type { PlacedDoc, UserInfo } from "@foundation/protocol";
import { lendWho } from "../shell/CardNotes";
import { whoAmI } from "../lib/api";
import { colorOf } from "../backend/mapping";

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
      <NotesOnMedia />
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
            <CardTrailView card="n1" marks={[mark("n1", "Wren", 0, "write", 4 * MIN, { what: "changed a card" })]} notes={[note("mn1", "n1", "Wren", "I rewrote this from the brief; the dates are unchanged.")]} />
          </Card>
          <div className="trail-demo-label">An agent's note on a card: a pill of faces under its bottom edge</div>
        </div>
        <div className="trail-demo-cell trail-demo-open">
          <Card title="Plan" lines="Dates, owners and the next step." w={240}>
            <CardTrailView card="n2" marks={[mark("n2", "Wren", 0, "write", 4 * MIN, { what: "changed a card" })]} notes={[note("mn2", "n2", "Wren", "I rewrote this from the brief; the dates are unchanged.")]} notesOpen />
          </Card>
          <div className="trail-demo-label">…and open: a glass thread, no coloured edge; Keep as a card puts it in the flow</div>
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

/** a person's note fixture (who put it here is lent: no board is open on the design page) */
const personNote = (id: string, about: string, text: string, ago: number): NoteMeta => ({ id, sectionId: "demo", name: text.slice(0, 30), x: 0, y: 0, float: false, bornAt: Date.now() - ago, w: 280, h: 160, text, about });

/**
 * Notes on media (2026-12-09): a glass pill inside the picture at its bottom right, with the faces of who left notes
 * (yours is your photo) and how many; a dot for one not opened yet; pressed, the thread under the card. The signed-in
 * person is read once (whoAmI) so the faces are real.
 */
function NotesOnMedia() {
  const [, ready] = useState(0);
  useEffect(() => {
    let live = true;
    void whoAmI().then(({ user }) => {
      if (!live) return;
      const self: UserInfo = user ?? { id: "u_me", email: "", name: "You", color: colorOf("u_me"), role: "member" };
      const at = Date.now() - 2 * 3600_000;
      const placed: Record<string, PlacedDoc> = {
        mm1: { by: self.id, name: self.name, at },
        mm2: { by: self.id, name: self.name, at: at - 86_400_000 },
        mm3: { by: "u_ada", name: "Ada Lovelace", at: at - 3600_000 },
        mm5: { by: self.id, name: self.name, at },
        mm6: { by: "u_grace", name: "Grace Hopper", at: at - 600_000 },
        mm7: { by: self.id, name: self.name, at },
      };
      lendWho(self, placed);
      ready((n) => n + 1);
    });
    return () => {
      live = false;
      lendWho(null);
    };
  }, []);
  const one = [personNote("mm1", "pic1", "Love the light on the left. Can we crop tighter for the deck?", 2 * 3600_000)];
  const pile = [
    personNote("mm2", "pile1", "These are the three finalists.", 26 * 3600_000),
    personNote("mm3", "pile1", "Second one reads best at small sizes.", 3 * 3600_000),
    note("mm4", "pile1", "Wren", "I matched each to its source file in Drive."),
    personNote("mm5", "pile1", "Agreed, going with the second.", 2 * 3600_000),
  ];
  const video = [personNote("mm6", "vid1", "The cut at 0:42 is a little early.", 600_000), personNote("mm7", "vid1", "Fixed in the next pass.", 300_000)];
  const Media = ({ id, w, h, notes, open, pile: isPile }: { id: string; w: number; h: number; notes: NoteMeta[]; open?: boolean; pile?: boolean }) => (
    <div className={`frame-card media-card cn-demo-media${isPile ? " is-stack" : ""}`} style={{ width: w, height: h }} data-cn-demo={id}>
      <div className="cn-demo-picture" />
      <CardTrailView card={id} marks={[]} notes={notes} notesOpen={open} />
    </div>
  );
  return (
    <div className="trail-demo-row trail-demo-open" data-trail-demo-media-notes>
      <div className="trail-demo-cell">
        <Media id="pic1" w={280} h={190} notes={one} />
        <div className="trail-demo-label">A picture with your note: your face and a count, inside at the bottom right</div>
      </div>
      <div className="trail-demo-cell">
        <Media id="pile1" w={280} h={190} notes={pile} pile />
        <div className="trail-demo-label">A pile: up to three faces (people round, an agent its figure), a dot for one you haven't opened</div>
      </div>
      <div className="trail-demo-cell">
        <Media id="vid1" w={280} h={160} notes={video} open />
        <div className="trail-demo-label">Open: the thread hangs under the card, glass, each note with its face, who and when; your line to add the next</div>
      </div>
    </div>
  );
}

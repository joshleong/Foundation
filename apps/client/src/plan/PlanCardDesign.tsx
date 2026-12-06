/**
 * The Plan card on #/design (2026-12-05): the same face the Plan grid draws (PlanCardFace), at 260, 400 and 560 wide,
 * in each state, with rows of its own and nothing sent; and the one line that tells several picked cards at once.
 */

import type { Plan, PlanCard, PlanEvidence, PlanFeedback } from "@foundation/protocol";
import { PLAN } from "../settings/plan";
import { PlanCardFace, PlanTellBar } from "../panels/PlanCardView";
import "../panels/plancard.css";

const plan: Plan = { ...PLAN, syncedAt: new Date(Date.now() - 3 * 3600_000).toISOString() };
const card: PlanCard = {
  id: "plan-grid",
  title: "The plan as a grid: every card a live object you can select, talk into and give feedback on, in step with GitHub",
  kind: "plan",
  milestone: plan.milestones.at(-1)?.id ?? "m1",
  area: "board",
  status: "review",
  body: "A section per column, every open card a card of its own drawn live from the plan file. Select one or several, type or talk into them, and agents read the feedback before they work the card and answer it. Sync with GitHub stays a person's press.",
  issue: 291,
};
const moved: PlanCard = { ...card, id: "logic-nodes", kind: "bug", title: "Logic nodes: watch, filter, gate and timer as cards on the wires", issue: null, moved: { by: "Josh", at: Date.now() - 600_000, from: "next" } };
const evidence: PlanEvidence[] = [
  { folder: "2026-11-07_plan-board", name: "01_board-day_card-moved-by-admin.jpg", kind: "image" },
  { folder: "2026-11-07_plan-board", name: "02_board-night.jpg", kind: "image" },
  { folder: "2026-11-07_plan-board", name: "04_design-page-night.jpg", kind: "image" },
  { folder: "2026-12-05_plan-grid", name: "plan-grid.webm", kind: "video" },
];
const t = Date.now();
const person: PlanFeedback = { id: "f1", card: card.id, by_user: "u_josh", by_agent: null, by_name: "Josh", text: "The chips are too loud next to the title. Quieter, and the issue number on the right.", file_id: null, at: t - 900_000, resolved_at: null, resolved_by: null };
const agent: PlanFeedback = { id: "f2", card: card.id, by_user: null, by_agent: "Claude", by_name: "Claude", text: "Made the chips hairline and moved the issue number to the right of the line. Screenshots are in the strip.", file_id: null, at: t - 300_000, resolved_at: null, resolved_by: null };
const done: PlanFeedback = { ...person, id: "f3", text: "Name the column in the hover.", resolved_at: t - 100_000, resolved_by: "Josh" };

const STATES: Array<{ name: string; face: Parameters<typeof PlanCardFace>[0] }> = [
  { name: "At rest", face: { panelId: "d1", cardId: card.id, card, plan, loaded: true, evidence: [], feedback: undefined, specimen: { rows: [] } } },
  { name: "Waiting on an answer", face: { panelId: "d2", cardId: card.id, card, plan, loaded: true, evidence, feedback: { open: 1, waiting: true }, specimen: { rows: [person], open: true } } },
  { name: "Answered", face: { panelId: "d3", cardId: card.id, card, plan, loaded: true, evidence, feedback: { open: 2, waiting: false }, specimen: { rows: [person, agent, done], open: true } } },
  { name: "Picked, recording", face: { panelId: "d4", cardId: card.id, card, plan, loaded: true, evidence: [], feedback: { open: 1, waiting: true }, specimen: { rows: [], picked: true, recording: true } } },
  { name: "Moved, no issue yet; a move refused", face: { panelId: "d5", cardId: moved.id, card: moved, plan, loaded: true, evidence: [], feedback: undefined, specimen: { rows: [], refused: "Only an admin can move cards on the plan" } } },
  { name: "No longer on the plan", face: { panelId: "d6", cardId: "an-old-card", card: null, plan, loaded: true, evidence: [], specimen: { rows: [] } } },
];

export function PlanCardDemo() {
  return (
    <div className="pc-demo" data-design="plan-card">
      {[260, 400, 560].map((w) => (
        <div key={w} className="pc-demo-row">
          <p className="pc-demo-w">{w}</p>
          <div className="pc-demo-cards">
            {STATES.map((s) => (
              <figure key={s.name} className="pc-demo-fig" style={{ width: w }}>
                <div className="pc-demo-card panel-plancard">
                  <PlanCardFace {...s.face} panelId={`${s.face.panelId}-${w}`} />
                </div>
                <figcaption>{s.name}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      ))}
      <div className="pc-demo-row">
        <p className="pc-demo-w">Several picked</p>
        <div className="pc-demo-cards">
          <PlanTellBar cards={["plan-grid", "logic-nodes", "council-dialog"]} titles={["The plan as a grid", "Logic nodes", "A council in dialog"]} inert />
        </div>
      </div>
    </div>
  );
}

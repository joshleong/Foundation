/**
 * #/design: a council in dialog (plan council-dialog). A whole session, scripted, at 260, 400 and 560; the role chips;
 * the convene sheet with a same-lab warning; a session at work with Stop.
 */

import { seatsFor, type CouncilSession, type CouncilTurn } from "@foundation/protocol";
import { ConveneSheet, RoleChip, RolePicker, SessionThread } from "../characters/CouncilSession";

const cast = seatsFor([
  { id: "s1", name: "Neon", provider: "gemini", role: "lead" },
  { id: "s2", name: "Astra", provider: "chatgpt", role: "challenger" },
  { id: "s3", name: "Wren", provider: "claude", role: "builder" },
  { id: "s4", name: "Pip", provider: "kimi", role: "builder" },
  { id: "s5", name: "Garnet", provider: "claude", role: "reviewer" },
]);

const t = (n: number, phase: CouncilTurn["phase"], seat: { id: string; name: string; provider: string }, more: Partial<CouncilTurn>): CouncilTurn => ({
  session: "cs_demo",
  n,
  phase,
  role: phase === "frame" || phase === "revise" || phase === "consolidate" ? "lead" : phase === "challenge" ? "challenger" : phase === "review" ? "reviewer" : "builder",
  seat: seat.id,
  name: seat.name,
  provider: seat.provider,
  dependsOn: n > 1 ? [n - 1] : [],
  state: "answered",
  private: false,
  ...more,
});
const [neon, astra, wren, pip, garnet] = [cast.lead!, cast.challengers[0], cast.builders[0], cast.builders[1], cast.reviewer!];

const turns: CouncilTurn[] = [
  t(1, "frame", neon, { text: "Goal: a stator lamination count the floor can trust.\nA professional would reconcile it against the supplier's packing list.\nProof: the Parts table's total equals FactoryForm's count of 48." }),
  t(2, "challenge", astra, { text: "1. It assumes FactoryForm counts laminations, not stacks.\n2. It assumes one supplier." }),
  t(3, "revise", neon, { text: "Accepted: 1. counts stacks — Wren converts stacks to laminations.\nRejected: 2. one supplier — the packing list names only Kapaʻa Metals.\nFinal plan: Wren builds the table, Pip wires FactoryForm." }),
  t(4, "build", wren, { text: "Built the Parts table with a stack-to-lamination column. Ran its total: 30." }),
  t(5, "build", pip, { withheld: "It read beyond the grid while it worked: only the person it worked for reads its answer", private: true }),
  t(6, "review", garnet, { text: "The total is 30, not 48.", verdict: { score: 2, sendBack: true, reasons: ["The total misses the 18 laminations in transit"], proofRun: true, proofResult: "30 against 48", proofPassed: false } }),
  t(7, "rework", wren, { text: "Added the 18 in transit as their own row. Total: 48." }),
  t(8, "rework", pip, { state: "skipped", reason: "Pip runs in T3's own thread: the session can't count or stop that run, or read its answer back, so its turn is skipped." }),
  t(9, "review", garnet, { text: "It meets the proof.", verdict: { score: 4, sendBack: false, reasons: ["48 on both sides"], proofRun: true, proofResult: "48 = 48", proofPassed: true } }),
  t(10, "consolidate", neon, { text: "True on the grid: the Parts table totals 48, wired to FactoryForm.\nChecked: Garnet ran the proof, 48 = 48.\nOpen: the supplier question.\nStill disputed: one supplier." }),
];

const done: CouncilSession = {
  id: "cs_demo",
  board: "demo",
  place: "board",
  line: "l1",
  ask: "Count the stator laminations we have",
  by: "You",
  mine: true,
  state: "done",
  cast,
  turns,
  maxTurns: 10,
  reworked: true,
  proof: "the Parts table's total equals FactoryForm's count of 48",
  disputed: ["2. one supplier — the packing list names only Kapaʻa Metals."],
  startedAt: Date.UTC(2026, 11, 5, 9, 0),
  endedAt: Date.UTC(2026, 11, 5, 9, 12),
};

const working: CouncilSession = { ...done, id: "cs_work", state: "build", reworked: false, disputed: [], endedAt: undefined, turns: [...turns.slice(0, 3), t(4, "build", wren, { state: "working", text: undefined }), t(5, "build", pip, { state: "working", withheld: undefined, private: false })] };

export function CouncilDialogSpecimen() {
  return (
    <div data-design-council-dialog style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
      <div className="f-eyebrow update-demo-label">Role chips: neutral ink, never violet</div>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", maxWidth: 560 }} data-design-role-chips>
        <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
          <RoleChip role="lead" />
          <RoleChip role="challenger" />
          <RoleChip role="builder" />
          <RoleChip role="reviewer" />
        </div>
        <RolePicker value="challenger" words />
        <RolePicker value="lead" />
      </div>
      <div className="f-eyebrow update-demo-label">Convene: the ask, who plays what (a warning when lead and challenger are one lab's), and the bound before the press</div>
      <div style={{ width: 400 }} data-design-convene>
        <ConveneSheet plan={{ cast: seatsFor([{ id: "a", name: "Wren", provider: "claude", role: "lead" }, { id: "b", name: "Basalt", provider: "claude", role: "challenger" }, { id: "c", name: "Pip", provider: "kimi" }]), runs: 8, maxTurns: 8 }} onStart={() => {}} onClose={() => {}} />
      </div>
      <div className="f-eyebrow update-demo-label">A whole session at 260, 400 and 560: the proof first, the phases as a thread, the review's pips, sent back once, how the proof stands, what is still disputed</div>
      <div className="adapt-row" style={{ alignItems: "flex-start" }} data-design-session-widths>
        {[260, 400, 560].map((w) => (
          <div key={w} style={{ width: w }} data-design-session-width={w}>
            <SessionThread session={done} onSession={() => {}} />
          </div>
        ))}
      </div>
      <div className="f-eyebrow update-demo-label">At work: two builders at once, and Stop</div>
      <div style={{ width: 400 }} data-design-session-working>
        <SessionThread session={working} onStop={() => {}} />
      </div>
    </div>
  );
}

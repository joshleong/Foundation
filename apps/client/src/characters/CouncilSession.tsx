/**
 * A council in dialog (plan council-dialog, 2026-12-05; protocol council.ts, server councilsession.ts): the role a seat
 * plays, the sheet a person convenes a session from, and the session as a thread of phases in the council's
 * conversation. Drawn from what the server sends; role chips are neutral ink, violet stays the agents' own marks.
 */

import { useState } from "react";
import { COUNCIL_ROLES, MAX_TURNS, MIN_TURNS, ROLES, phaseOf, proofStanding, type CouncilCast, type CouncilCastSeat, type CouncilRole, type CouncilSession, type CouncilTurn } from "@foundation/protocol";
import { ProviderMark, type Provider } from "./providers";
import type { SessionPlan } from "../lib/councilSessions";
import "./councilsession.css";

export function RoleChip({ role }: { role: CouncilRole }) {
  return (
    <span className="cs-role" data-role-chip={role} data-tip={ROLES[role].does}>
      <span aria-hidden>{ROLES[role].glyph}</span>
      {ROLES[role].label}
    </span>
  );
}

/** the four roles as chips; `words`: each with its sentence (adding a seat) */
export function RolePicker({ value, onPick, words, disabled }: { value: CouncilRole; onPick?: (r: CouncilRole) => void; words?: boolean; disabled?: boolean }) {
  return (
    <div className={`cs-roles${words ? " has-words" : ""}`} role="radiogroup" aria-label="Its role on the council">
      {COUNCIL_ROLES.map((r) => (
        <button key={r} type="button" role="radio" aria-checked={value === r} className={`cs-role-pick${value === r ? " is-on" : ""}`} disabled={disabled} onClick={() => onPick?.(r)} data-role-pick={r} data-tip={words ? undefined : ROLES[r].does}>
          <b>
            <span aria-hidden>{ROLES[r].glyph}</span> {ROLES[r].label}
          </b>
          {words && <span>{ROLES[r].does}</span>}
        </button>
      ))}
    </div>
  );
}

const castRows = (c: CouncilCast): Array<{ seat: CouncilCastSeat; role: CouncilRole }> => [
  ...(c.lead ? [{ seat: c.lead, role: "lead" as const }] : []),
  ...c.challengers.map((seat) => ({ seat, role: "challenger" as const })),
  ...c.builders.map((seat) => ({ seat, role: "builder" as const })),
  ...(c.reviewer ? [{ seat: c.reviewer, role: "reviewer" as const }] : []),
];

/** the sheet a session is convened from: the ask, who plays what, and how many runs the press allows */
export function ConveneSheet({ plan, onStart, onClose, busy }: { plan: SessionPlan; onStart: (ask: string, maxTurns: number) => void; onClose: () => void; busy?: boolean }) {
  const [ask, setAsk] = useState("");
  const [turns, setTurns] = useState(Math.min(MAX_TURNS, Math.max(MIN_TURNS, plan.runs || plan.maxTurns)));
  const c = plan.cast;
  const sameLab = c.lead && c.challengers.some((s) => s.provider === c.lead!.provider);
  const n = Math.min(MAX_TURNS, Math.max(MIN_TURNS, Math.round(turns) || MIN_TURNS));
  return (
    <div className="cs-sheet f-paper" data-convene-sheet role="dialog" aria-label="Convene the council">
      <header className="cs-sheet-head">
        <b>Convene the council</b>
        <button type="button" className="cs-x" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>
      <label className="cs-field">
        <span>The ask</span>
        <textarea rows={3} value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="What should the council work out, build and check?" data-convene-ask />
      </label>
      <div className="cs-field">
        <span>Who plays what</span>
        {c.lead ? (
          <ul className="cs-cast" data-convene-cast>
            {castRows(c).map(({ seat, role }) => (
              <li key={`${role}-${seat.id}`}>
                <ProviderMark provider={seat.provider as Provider} size={18} />
                <b>{seat.name}</b>
                <RoleChip role={role} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="cs-note">Nobody sits on this council yet: add an agent first.</p>
        )}
        {sameLab && (
          <p className="cs-warn" data-convene-same-lab>
            The lead and the challenger are the same lab's model: a challenger from another lab sees different things.
          </p>
        )}
        {c.lead && !c.challengers.length && <p className="cs-note">No challenger: nobody attacks the plan before it's built.</p>}
        {c.lead && !c.reviewer && <p className="cs-note">No reviewer: nobody checks the work against its proof.</p>}
      </div>
      <label className="cs-field cs-turns">
        <span>Runs</span>
        <input type="number" min={MIN_TURNS} max={MAX_TURNS} value={turns} onChange={(e) => setTurns(Number(e.target.value))} data-convene-turns />
        <small data-convene-bound>
          At most {n} runs on these seats' own plans or keys{plan.runs > n ? `; a full session here takes ${plan.runs}, so it may end early` : ""}.
        </small>
      </label>
      <button type="button" className="f-pill is-accent" disabled={busy || !ask.trim() || !c.lead} onClick={() => onStart(ask.trim(), n)} data-convene-start>
        {busy ? "Starting…" : `Start · at most ${n} runs`}
      </button>
    </div>
  );
}

const TURN_WORDS: Record<CouncilTurn["state"], string> = { waiting: "waiting", working: "at work", answered: "", none: "finished without a word", skipped: "skipped", failed: "failed" };

function Pips({ score }: { score: number | null }) {
  return (
    <span className="cs-pips" role="img" aria-label={score ? `Scored ${score} of 5` : "No score could be read"} data-score={score ?? "none"}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={score && i <= score ? "is-on" : ""} />
      ))}
    </span>
  );
}

/** a turn's words; the lead's answers to the challenge as accepted and rejected lines */
function Words({ turn }: { turn: CouncilTurn }) {
  if (!turn.text) return null;
  // a review's machine-readable verdict is drawn as its pips and reasons, not as its json
  if (turn.verdict) return <p className="cs-words">{turn.text.replace(/```(?:json)?\s*[\s\S]*?```/gi, "").trim()}</p>;
  if (turn.phase !== "revise") return <p className="cs-words">{turn.text}</p>;
  return (
    <div className="cs-words">
      {turn.text.split("\n").map((l, i) => {
        const m = /^[\s*_-]*(accepted|rejected)\**\s*:\s*(.*)$/i.exec(l);
        return m ? (
          <p key={i} className={`cs-answer is-${m[1].toLowerCase()}`} data-answer={m[1].toLowerCase()}>
            <b>{m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase()}</b> {m[2]}
          </p>
        ) : (
          <p key={i}>{l}</p>
        );
      })}
    </div>
  );
}

function Turn({ turn, onSession }: { turn: CouncilTurn; onSession?: (session: string, name: string) => void }) {
  const v = turn.verdict;
  return (
    <div className={`cs-turn is-${turn.state}`} data-council-turn={turn.n} data-turn-state={turn.state} data-turn-phase={turn.phase}>
      {turn.provider ? <ProviderMark provider={turn.provider as Provider} size={18} /> : <span className="cs-nomark" aria-hidden />}
      <div>
        <div className="cs-turn-head">
          {turn.name && <b>{turn.name}</b>}
          <RoleChip role={turn.role} />
          {turn.state !== "answered" && <span className="cs-state">{TURN_WORDS[turn.state]}</span>}
          {turn.agentSession && onSession && (
            <button type="button" className="council-talk-open" onClick={() => onSession(turn.agentSession!, turn.name)}>
              Session
            </button>
          )}
        </div>
        {turn.reason && turn.state !== "answered" && <p className="cs-reason">{turn.reason}</p>}
        {v && (
          <div className="cs-verdict" data-verdict={v.sendBack ? "back" : "pass"}>
            <Pips score={v.score} />
            {v.sendBack && <span className="cs-back">sent back</span>}
            {v.reasons.length > 0 && (
              <ul>
                {v.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {turn.withheld ? <p className="cs-withheld">{turn.withheld}</p> : <Words turn={turn} />}
      </div>
    </div>
  );
}

const ENDED = ["done", "stopped", "failed"];

/** the session under its ask: the proof first, the phases as a thread, and how it ended */
export function SessionThread({ session: s, onStop, onSession }: { session: CouncilSession; onStop?: () => void; onSession?: (session: string, name: string) => void }) {
  const groups: Array<{ key: string; phase: CouncilTurn["phase"]; turns: CouncilTurn[] }> = [];
  for (const t of s.turns) {
    const last = groups.at(-1);
    if (last && last.phase === t.phase) last.turns.push(t);
    else groups.push({ key: `${t.phase}-${t.n}`, phase: t.phase, turns: [t] });
  }
  const ended = ENDED.includes(s.state);
  const lastReview = [...s.turns].reverse().find((t) => t.verdict)?.verdict;
  const used = s.turns.filter((t) => t.state !== "skipped").length;
  return (
    <div className="council-session" data-council-session={s.id} data-session-state={s.state}>
      <p className="cs-proof" data-session-proof>
        <b>Proof</b> {s.proof ?? (s.turns.length ? "none named" : "the lead names it first")}
      </p>
      {groups.map((g) => (
        <section key={g.key} className="cs-phase" data-phase={g.phase}>
          <h4>{phaseOf(g.phase).label}</h4>
          {g.turns.map((t) => (
            <Turn key={t.n} turn={t} onSession={onSession} />
          ))}
        </section>
      ))}
      <footer className="cs-foot">
        <span className="cs-standing" data-session-standing>
          {ended ? (s.state === "done" ? "Done" : s.state === "stopped" ? "Stopped" : "Failed") : `At ${phaseOf(s.state as CouncilTurn["phase"]).label.toLowerCase()}`} · {used} of at most {s.maxTurns} runs{s.reworked ? " · sent back once" : ""}
        </span>
        {ended && <span className="cs-standing" data-proof-standing>Proof: {proofStanding(lastReview)}</span>}
        {s.note && <span className="cs-note">{s.note}</span>}
        {ended && s.disputed.length > 0 && (
          <div className="cs-disputed" data-session-disputed>
            <b>Still disputed</b>
            <ul>
              {s.disputed.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          </div>
        )}
        {!ended && s.mine && onStop && (
          <button type="button" className="f-pill" onClick={onStop} data-session-stop>
            Stop
          </button>
        )}
      </footer>
    </div>
  );
}

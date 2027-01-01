/**
 * Control's section in the clipboard (2026-12-30, Josh: "the clipboard should have a special control section that
 * keeps its chain of thought and history of what it's doing, but make it dismissible").
 *
 * What it is doing now, a line for each thing it saw, thought, said and pressed, with Stop, and the step it is asking
 * about; then a place to ask; then what it did before. Put away, it goes on, and what it says or asks comes up over
 * the taskbar (controlWindow.tsx).
 */
import { useLayoutEffect, useRef, useState } from "react";
import { dayTime } from "./clip";
import { controlAnswer, controlClear, controlStart, controlStop } from "./control";
import type { ControlWho, Hands, Run, Step } from "./controlRun";
import { SureButton } from "./LiveTake";
import { AgentGlyph, CloseGlyph, StopGlyph, TrashGlyph } from "../shell/glyphs";
import "./control.css";

const STATE: Record<Run["state"], string> = { running: "Working", done: "Finished", stopped: "Stopped", failed: "Didn't finish" };
const lineOf = (s: Step) => (s.kind === "look" ? `Looked at ${s.text || "the screen"}` : s.kind === "refused" ? `Held back: ${s.text}` : s.text);

export function Steps({ run }: { run: Run }) {
  const list = useRef<HTMLOListElement>(null);
  // it follows the newest line, unless a person has gone back up to read
  const low = useRef(true);
  useLayoutEffect(() => {
    if (low.current && run.state === "running") list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [run.steps.length, run.state]);
  return (
    <ol ref={list} className="ct-steps" role="log" tabIndex={0} aria-label="What Control has done" onScroll={(e) => (low.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 24)}>
      {run.steps.map((s, i) => (
        <li key={i} className={`is-${s.kind}`}>
          <span>{lineOf(s)}</span>
          <time>{`${s.t.toFixed(1)} s`}</time>
        </li>
      ))}
      {run.state === "running" && !run.asks && (
        <li className="is-now">
          <span>{run.steps.length ? "Thinking" : "Starting"}</span>
        </li>
      )}
      {run.state !== "running" && run.why && (
        <li className="is-refused">
          <span>{run.why}</span>
        </li>
      )}
    </ol>
  );
}

function Before({ runs }: { runs: Run[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="ct-before">
      <div className="ct-row">
        <h4>Earlier</h4>
        <SureButton label="Clear the history" sure="Clear it all?" glyph={<TrashGlyph size={14} />} onSure={() => void controlClear()} />
      </div>
      {runs.map((r) => (
        <div key={r.id} className="ct-run">
          <button type="button" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
            <b>{r.task}</b>
            <span>{`${STATE[r.state]} · ${dayTime(r.at)}`}</span>
          </button>
          {open === r.id && <Steps run={r} />}
        </div>
      ))}
    </div>
  );
}

/** the step it may not take without a yes. Where the keyboard is stays where it was: neither answer takes it */
export function Asks({ run }: { run: Run }) {
  if (!run.asks) return null;
  return (
    <div className="ct-asks" role="group" aria-label="Control is asking you">
      <b>{`${run.asks.what}?`}</b>
      {run.asks.why && <span>{run.asks.why}</span>}
      <div className="ct-row">
        <button type="button" className="cb-act" onClick={() => void controlAnswer(run, true)}>
          Allow this
        </button>
        <button type="button" className="cb-act" onClick={() => void controlAnswer(run, false)}>
          No
        </button>
      </div>
    </div>
  );
}

const WHO: Record<ControlWho, string> = { practice: "Practice", claude: "Claude" };
const HANDS: Record<Hands, string> = { plan: "Only plan", each: "Ask me each step", free: "Do it" };
const HOW: Record<Hands, string> = {
  plan: "It looks once and says what it would do. Nothing is pressed or typed.",
  each: "It uses your mouse and keyboard, one step at a time, once you allow each.",
  free: "It uses your mouse and keyboard. It still asks before it sends, buys, deletes or agrees to anything.",
};

function Choice<T extends string>({ name, label, of, value, onPick }: { name: string; label: string; of: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="ct-models" role="radiogroup" aria-label={label}>
      {of.map(([v, said]) => (
        <label key={v}>
          <input type="radio" name={name} checked={value === v} onChange={() => onPick(v)} />
          <span>{said}</span>
        </label>
      ))}
    </div>
  );
}

export function ControlPane({ runs, minds, onAway }: { runs: Run[]; minds: ControlWho[]; onAway: () => void }) {
  const [task, setTask] = useState("");
  const [who, setWho] = useState<ControlWho>("practice");
  const [hands, setHands] = useState<Hands>("plan");
  const [said, setSaid] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [now, ...rest] = runs;
  const running = now?.state === "running";
  const start = () => {
    if (!task.trim() || starting || running) return;
    setSaid(null);
    setStarting(true);
    void controlStart(task, who, hands)
      .then(() => setTask(""), (e) => setSaid(String((e as Error)?.message ?? e)))
      .finally(() => setStarting(false));
  };
  return (
    <section className="ct" aria-label="Control" data-control={now?.state ?? "none"}>
      <header className="ct-row">
        <AgentGlyph />
        <h3>Control</h3>
        <span className="ct-state">{now ? (now.asks ? "Asking you" : STATE[now.state]) : "Ready"}</span>
        {running && (
          <button type="button" className="cb-act" onClick={() => void controlStop()}>
            <StopGlyph size={12} />
            Stop
          </button>
        )}
        <button type="button" className="cb-round" aria-label="Put Control away" data-tip={running ? "Put this away. Control goes on" : "Put this away"} onClick={onAway}>
          <CloseGlyph />
        </button>
      </header>
      {now && (
        <div className="ct-now">
          <p>{now.task}</p>
          <Steps key={now.id} run={now} />
          <Asks run={now} />
          {running && now.hands !== "plan" && <p className="ct-note">Press Esc twice, or use your own mouse or keyboard, and it stops.</p>}
        </div>
      )}
      {!running && (
        <form className="ct-ask" onSubmit={(e) => (e.preventDefault(), start())}>
          <textarea className="ct-task" rows={2} aria-label="What Control should do" placeholder="What should it do on this computer?" value={task} onChange={(e) => setTask(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), start())} />
          {minds.length > 1 && <Choice name="ct-who" label="Who plans it" of={minds.map((m) => [m, WHO[m]])} value={who} onPick={setWho} />}
          {who !== "practice" && <Choice name="ct-hands" label="What it may do" of={(["plan", "each", "free"] as const).map((h) => [h, HANDS[h]])} value={hands} onPick={setHands} />}
          <p className="ct-note">
            {who === "practice"
              ? "A made-up plan on a made-up window, to see how it works. Nothing leaves this computer, and nothing is pressed or typed."
              : `${HOW[hands]} Pictures of the window in front go to Anthropic, through your Claude Code sign-in, and count against your plan.`}
          </p>
          {said && (
            <p className="ct-said" role="alert">
              {said}
            </p>
          )}
          <button type="submit" className="cb-act is-main" disabled={!task.trim() || starting}>
            {who === "practice" ? "Plan it" : hands === "plan" ? "Share the window and plan" : "Share the window and start"}
          </button>
        </form>
      )}
      {rest.length > 0 && <Before runs={rest} />}
    </section>
  );
}

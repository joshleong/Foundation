/**
 * Freefall's section in the clipboard (2026-12-30, Josh: "the clipboard should have a special control section that
 * keeps its chain of thought and history of what it's doing, but make it dismissible").
 *
 * What it is doing now, a line for each thing it saw, thought, said and would press, with Stop; then a place to ask;
 * then what it did before. Put away, it goes on, and what it says comes up over the taskbar (freefallWindow.tsx).
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { dayTime } from "./clip";
import { freefallClear, freefallStart, freefallStop, freefallWatch } from "./freefall";
import { plainly, type FreefallModel, type Run, type Step } from "./freefallRun";
import { SureButton } from "./LiveTake";
import { AgentGlyph, CloseGlyph, StopGlyph, TrashGlyph } from "../shell/glyphs";
import "./freefall.css";

const STATE: Record<Run["state"], string> = { running: "Working", done: "Finished", stopped: "Stopped", failed: "Didn't finish" };
const lineOf = (s: Step) => (s.kind === "look" ? "Looked at the screen" : s.kind === "act" ? plainly(s.text) : s.kind === "refused" ? `Held back: ${plainly(s.text)}` : s.text);

export function Steps({ run }: { run: Run }) {
  const list = useRef<HTMLOListElement>(null);
  // it follows the newest line, unless a person has gone back up to read
  const low = useRef(true);
  useLayoutEffect(() => {
    if (low.current && run.state === "running") list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [run.steps.length, run.state]);
  return (
    <ol ref={list} className="ff-steps" role="log" tabIndex={0} aria-label="What Freefall has done" onScroll={(e) => (low.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 24)}>
      {run.steps.map((s, i) => (
        <li key={i} className={`is-${s.kind}`}>
          <span>{lineOf(s)}</span>
          <time>{`${s.t.toFixed(1)} s`}</time>
        </li>
      ))}
      {run.state === "running" && (
        <li className="is-now">
          <span>{run.steps.length ? "Thinking" : "Starting"}</span>
        </li>
      )}
      {run.state === "failed" && run.why && (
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
    <div className="ff-before">
      <div className="ff-row">
        <h4>Earlier</h4>
        <SureButton label="Clear the history" sure="Clear it all?" glyph={<TrashGlyph size={14} />} onSure={() => void freefallClear()} />
      </div>
      {runs.map((r) => (
        <div key={r.id} className="ff-run">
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

export function FreefallPane({ runs, onAway }: { runs: Run[]; onAway: () => void }) {
  const [task, setTask] = useState("");
  const [model, setModel] = useState<FreefallModel>("practice");
  const [said, setSaid] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    void freefallWatch(true);
    return () => void freefallWatch(false);
  }, []);
  const [now, ...rest] = runs;
  const running = now?.state === "running";
  const start = () => {
    if (!task.trim() || starting || running) return;
    setSaid(null);
    setStarting(true);
    void freefallStart(task, model)
      .then(() => setTask(""), (e) => setSaid(String((e as Error)?.message ?? e)))
      .finally(() => setStarting(false));
  };
  return (
    <section className="ff" aria-label="Freefall" data-freefall={now?.state ?? "none"}>
      <header className="ff-row">
        <AgentGlyph />
        <h3>Freefall</h3>
        <span className="ff-state">{now ? STATE[now.state] : "Ready"}</span>
        {running && (
          <button type="button" className="cb-act" onClick={() => void freefallStop()}>
            <StopGlyph size={12} />
            Stop
          </button>
        )}
        <button type="button" className="cb-round" aria-label="Put Freefall away" data-tip={running ? "Put this away. Freefall goes on" : "Put this away"} onClick={onAway}>
          <CloseGlyph />
        </button>
      </header>
      {now && (
        <div className="ff-now">
          <p>{now.task}</p>
          <Steps key={now.id} run={now} />
        </div>
      )}
      {!running && (
        <form className="ff-ask" onSubmit={(e) => (e.preventDefault(), start())}>
          <textarea className="ff-task" rows={2} aria-label="What Freefall should do" placeholder="What should it do on this computer?" value={task} onChange={(e) => setTask(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), start())} />
          <div className="ff-models" role="radiogroup" aria-label="Who plans it">
            {(["practice", "chatgpt"] as const).map((m) => (
              <label key={m}>
                <input type="radio" name="ff-model" checked={model === m} onChange={() => setModel(m)} />
                <span>{m === "practice" ? "Practice" : "ChatGPT"}</span>
              </label>
            ))}
          </div>
          <p className="ff-note">
            {model === "practice"
              ? "A made-up plan, to see how it works. Nothing leaves this computer, and nothing is clicked or typed."
              : "Pictures of your whole screen go to OpenAI, through your Codex sign-in, and count against your ChatGPT plan. It only plans: nothing is clicked or typed."}
          </p>
          {said && (
            <p className="ff-said" role="alert">
              {said}
            </p>
          )}
          <button type="submit" className="cb-act is-main" disabled={!task.trim() || starting}>
            {model === "practice" ? "Plan it" : "Share my screen and plan"}
          </button>
        </form>
      )}
      {rest.length > 0 && <Before runs={rest} />}
    </section>
  );
}

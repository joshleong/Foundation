/**
 * The conversation with one agent, in its pane (2026-12-09, Josh: "The rest should be a thoughtfully and
 * typographically constructed conversation, with the text box built into the foundation UI with voice options, the
 * ability to dragg and add images … and primarily focus on the last conversation and her thinking, being careful to
 * render all of the thinking, assets logic and math that she uses and how she interacts with objects and the history").
 *
 * - **Turns** (turnModel.ts): what you asked, then her work in order, then what she said. The last turn is open and
 *   whole; earlier ones fold to the ask and the answer, and open on a press.
 * - **Thinking** is a card of its own: every word she reasoned, set as she wrote it (markdown, formulas set as
 *   formulas: agentText.ts). Nothing is clipped in the last turn.
 * - **A tool step** says what it did to the grid (an eye for a read, a pen for a change, braces for a script, a tick
 *   for the plan), names the object it was about, and opens to everything it was given and everything that came back,
 *   with the grid's own pictures and files it touched shown as pictures.
 * - **The composer** is the pane's foot: words, a microphone (lib/voice), and pictures or files dropped, pasted or
 *   picked. A file goes to the grid's archive first (an upload is archived, never deleted) and is named in the ask.
 *
 * Whose runs: only the asker's own (GET /api/agent/seat-runs): a transcript holds the agent's full reasoning and what
 * it read, so nobody else is shown it (docs/agent-harness.md §2).
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { uploadFile, type UploadedFile } from "../lib/api";
import { listen, voiceAvailable, type Listening } from "../lib/voice";
import { CloseGlyph, EyeGlyph, ImageGlyph, MicGlyph, PenGlyph, ScriptGlyph, SendGlyph, SparkGlyph, TickGlyph } from "../shell/glyphs";
import { useActiveBoard } from "../shell/Presence";
import { ago } from "../shell/SidePane";
import { titleOf } from "../state/sessions";
import { openSession, toast } from "../state/ui";
import { openTrail } from "../trail/state";
import { agentHtml } from "./agentText";
import { tellSeat, type CouncilSeat } from "./Council";
import { PROVIDER_NAME } from "./providers";
import { outcomeOf, useSeatTurns, type TraceRun } from "./RunTrace";
import "./agentpane.css";
import { answerOf, askText, turnSteps, turnTally, type StepAct, type TurnStep } from "./turnModel";

const dur = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};
const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

/** an agent's words, set: markdown and formulas */
function Prose({ text, className }: { text: string; className?: string }) {
  const html = useMemo(() => agentHtml(text), [text]);
  return <div className={`agent-prose note-rendered${className ? ` ${className}` : ""}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

const ACT_WORD: Record<StepAct, string> = { read: "Read", write: "Changed the grid", plan: "Plan", script: "Ran a script" };
function ActGlyph({ act }: { act: StepAct }) {
  if (act === "read") return <EyeGlyph size={14} />;
  if (act === "plan") return <TickGlyph size={14} />;
  if (act === "script") return <ScriptGlyph size={14} />;
  return <PenGlyph size={14} />;
}

/** a result that is data (JSON, a table of lines) reads in the code face; a sentence reads as a sentence */
const looksLikeData = (s: string) => /^[\s]*[[{]/.test(s) || s.split("\n").length > 3;

function ThoughtCard({ text, whole }: { text: string; whole: boolean }) {
  const long = text.length > 420;
  const [open, setOpen] = useState(whole);
  return (
    <div className={`agent-thought${!open && long ? " is-folded" : ""}`}>
      <div className="agent-thought-head">
        <SparkGlyph size={14} />
        <span>Thinking</span>
        <i>{words(text)} words</i>
      </div>
      <Prose text={text} className="agent-thought-text" />
      {long && !whole && (
        <button type="button" className="agent-more" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Fold" : "All of it"}
        </button>
      )}
    </div>
  );
}

function ToolStep({ step, live, brief }: { step: Extract<TurnStep, { kind: "tool" }>; live: boolean; brief?: boolean }) {
  const state = step.result ? (step.result.ok ? "ok" : "bad") : live ? "live" : "none";
  const has = step.args.length > 0 || Boolean(step.result?.summary) || step.assets.length > 0;
  const head = (
    <>
      <span className="agent-tool-act" data-tip={ACT_WORD[step.act]} aria-label={ACT_WORD[step.act]}>
        <ActGlyph act={step.act} />
      </span>
      <b>{step.label}</b>
      {step.target && <span className="agent-tool-target">{step.target}</span>}
      <span className="agent-tool-state" data-state={state}>
        {state === "bad" ? "Failed" : state === "live" ? <span className="run-dots" aria-label="working"><i /><i /><i /></span> : null}
      </span>
    </>
  );
  // an earlier state of the plan is one line: the plan as it last stood is the one shown whole
  if (step.plan && brief)
    return (
      <div className={`agent-tool is-plan is-${state}`}>
        <div className="agent-tool-head">
          {head}
          <span className="agent-tool-count">
            {step.plan.steps.filter((s) => s.status === "done").length} of {step.plan.steps.length}
          </span>
        </div>
      </div>
    );
  if (step.plan)
    return (
      <div className={`agent-tool is-plan is-${state}`}>
        <div className="agent-tool-head">{head}</div>
        <ol className="agent-plan">
          {step.plan.steps.map((s, i) => (
            <li key={i} data-plan-status={s.status}>
              <span className="agent-plan-mark" aria-hidden />
              {s.text}
            </li>
          ))}
        </ol>
      </div>
    );
  if (!has) return <div className={`agent-tool is-${step.act} is-${state}`}><div className="agent-tool-head">{head}</div></div>;
  return (
    <details className={`agent-tool is-${step.act} is-${state}`} open={state === "bad" || undefined}>
      <summary className="agent-tool-head">{head}</summary>
      <div className="agent-tool-body">
        {step.args.length > 0 && (
          <dl className="agent-tool-args">
            {step.args.map((a) => (
              <div key={a.key}>
                <dt>{a.key}</dt>
                <dd>{a.code ? <pre>{a.value}</pre> : a.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {step.result?.summary && (
          <div className="agent-tool-result">
            <span className="agent-eyebrow">{step.result.ok ? "Came back" : "Failed with"}</span>
            {looksLikeData(step.result.summary) ? <pre>{step.result.summary}</pre> : <p>{step.result.summary}</p>}
          </div>
        )}
        {step.assets.length > 0 && <Prose className="agent-tool-assets" text={step.assets.map((u) => `![](${u})`).join(" ")} />}
      </div>
    </details>
  );
}

function TurnView({ run, seat, latest }: { run: TraceRun; seat: CouncilSeat; latest: boolean }) {
  const steps = useMemo(() => turnSteps(run.events), [run.events]);
  const out = outcomeOf(run);
  const tally = turnTally(steps);
  const answer = run.status === "running" ? null : answerOf(steps);
  // the answer is set apart at the end; the work is everything before it
  const lastSaid = answer ? steps.map((s) => s.kind).lastIndexOf("said") : -1;
  const work = lastSaid >= 0 ? steps.filter((_, i) => i !== lastSaid) : steps;
  const lastPlan = work.reduce((at, s, i) => (s.kind === "tool" && s.plan ? i : at), -1);
  const [open, setOpen] = useState(latest);
  useEffect(() => setOpen(latest), [latest]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (run.status !== "running") return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [run.status]);
  const took = run.finishedAt ? run.finishedAt - run.at : run.status === "running" ? now - run.at : undefined;
  const live = run.status === "running";
  return (
    <article className={`agent-turn${latest ? " is-latest run-trace" : ""} is-${out.tone}`} {...(latest ? { "data-run-trace": out.tone, "aria-label": "Its last run, step by step" } : { "data-turn": out.tone })}>
      <header className="agent-ask">
        <span className="agent-eyebrow">
          You <time>{ago(run.at)}</time>
        </span>
        <Prose text={askText(run.prompt)} className="agent-ask-text" />
      </header>

      {work.length > 0 && !open && (
        <button type="button" className="agent-work-fold" onClick={() => setOpen(true)} aria-expanded={false}>
          <SparkGlyph size={14} />
          {[tally.thoughts && `${tally.thoughts} thought${tally.thoughts === 1 ? "" : "s"}`, tally.reads && `${tally.reads} read${tally.reads === 1 ? "" : "s"}`, tally.writes && `${tally.writes} change${tally.writes === 1 ? "" : "s"}`, tally.failed && `${tally.failed} failed`].filter(Boolean).join(" · ") || `${work.length} steps`}
        </button>
      )}
      {(open || !work.length) && (
        <ol className="agent-steps">
          {steps.length === 0 && <li className="agent-step is-quiet">{live ? "Reading the ask…" : "It ended without a step."}</li>}
          {work.map((s, i) => (
            <li key={i} className={`agent-step is-${s.kind}`} data-step={s.kind} data-tool={s.kind === "tool" ? s.name : undefined}>
              {s.kind === "thought" && <ThoughtCard text={s.text} whole={latest} />}
              {s.kind === "tool" && <ToolStep step={s} live={live && i === work.length - 1} brief={i !== lastPlan} />}
              {s.kind === "said" && <Prose text={s.text} className="agent-aside" />}
              {s.kind === "error" && (
                <div className="agent-error" role="alert">
                  <b>Stopped on an error</b>
                  <p>{s.text}</p>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {answer && (
        <div className="agent-answer" style={{ ["--crew" as string]: `var(--color-crew-${seat.hue % 6})` }} data-step="said">
          <span className="agent-eyebrow">
            <span className="council-dot" aria-hidden /> {seat.name}
          </span>
          <Prose text={answer} className="agent-answer-text" />
        </div>
      )}

      <footer className="agent-turn-foot">
        <span className={`run-trace-outcome is-${out.tone}`} data-run-outcome={out.word}>
          {out.tone === "live" && (
            <span className="run-dots" aria-hidden>
              <i />
              <i />
              <i />
            </span>
          )}
          {out.word}
        </span>
        {took !== undefined && <time>{dur(took)}</time>}
        {open && work.length > 0 && !latest && (
          <button type="button" className="agent-more" onClick={() => setOpen(false)}>
            Fold
          </button>
        )}
        {run.session && (
          <button type="button" className="agent-more agent-turn-open" onClick={() => openSession({ id: run.session!, kind: "agent", title: titleOf(run.prompt) })} data-run-trace-open>
            Whole session
          </button>
        )}
      </footer>
    </article>
  );
}

const SHOWN = 4;

/** the turns, oldest at the top and the last one open at the foot, where the composer is */
export function Conversation({ seat }: { seat: CouncilSeat }) {
  const name = seat.alias ?? seat.name;
  const runs = useSeatTurns(seat);
  const [all, setAll] = useState(false);
  const turns = useMemo(() => [...runs].reverse(), [runs]);
  const shown = all ? turns : turns.slice(-SHOWN);
  const end = useRef<HTMLDivElement>(null);
  const lastKey = turns.at(-1) ? `${turns.at(-1)!.at}:${turns.at(-1)!.events.length}:${turns.at(-1)!.status}` : "";
  // the last turn stays in view as it grows, unless the person has scrolled up to read
  const stuck = useRef(true);
  useEffect(() => {
    const sc = end.current?.closest<HTMLElement>(".agents-scroll");
    if (!sc) return;
    const on = () => (stuck.current = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80);
    sc.addEventListener("scroll", on, { passive: true });
    return () => sc.removeEventListener("scroll", on);
  }, []);
  useLayoutEffect(() => {
    const sc = end.current?.closest<HTMLElement>(".agents-scroll");
    if (sc && stuck.current) sc.scrollTop = sc.scrollHeight;
  }, [lastKey]);
  return (
    <div className="thinking-module agent-talk" data-thinking-module={name}>
      <div className="thinking-module-head">
        <span className="thinking-module-title">Conversation</span>
        <button
          type="button"
          className="f-pill thinking-module-open"
          onClick={() => openTrail({ crew: seat.crewId ?? null, name })}
          data-tip={`Open the grid behind this one: ${name}'s chain of thought and steps, where it is working, and every other agent at work beside it`}
          data-thinking-open
        >
          Expand ⤢
        </button>
      </div>
      {turns.length === 0 && (
        <section className="run-trace is-empty agent-talk-empty" data-run-trace="none">
          <p>
            Nothing you asked {name} on this grid yet. Write below: what {name} thinks, reads and changes shows here, step by step.
          </p>
        </section>
      )}
      {turns.length > shown.length && (
        <button type="button" className="agent-more agent-talk-earlier" onClick={() => setAll(true)}>
          {turns.length - shown.length} earlier
        </button>
      )}
      {shown.map((r, i) => (
        <TurnView key={r.id ?? `${r.session}:${r.at}`} run={r} seat={seat} latest={i === shown.length - 1} />
      ))}
      <div ref={end} />
    </div>
  );
}

// ---------------------------------------------------------------- the composer

interface Attachment {
  key: number;
  name: string;
  image: boolean;
  /** a local preview while it uploads, and after */
  preview?: string;
  state: "sending" | "done" | "failed";
  progress: number;
  file?: UploadedFile;
  error?: string;
}

let attachKey = 0;
const MAX_FILES = 8;
const MAX_BYTES = 25 * 1024 * 1024;

/** the foot of the agent's pane: write, speak, or drop pictures and files; Enter sends, Shift+Enter breaks the line */
export function Composer({ seat, sec }: { seat: CouncilSeat; sec: { id: string; name: string } | null }) {
  const board = useActiveBoard();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [over, setOver] = useState(false);
  const [hearing, setHearing] = useState<Listening | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  useEffect(() => () => hearing?.cancel(), [hearing]);
  useEffect(
    () => () => {
      for (const f of filesRef.current) if (f.preview) URL.revokeObjectURL(f.preview);
    },
    [],
  );
  const filesRef = useRef(files);
  filesRef.current = files;

  // the box grows with what's written, to a third of the pane, then scrolls
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  const add = (list: Iterable<File>) => {
    const boardId = board?.boardId;
    if (!boardId) return toast("Open a grid first: a file is kept with its grid.", "bad");
    for (const file of list) {
      if (filesRef.current.length >= MAX_FILES) {
        toast(`${MAX_FILES} files at most with one ask.`, "warn");
        break;
      }
      if (file.size > MAX_BYTES) {
        toast(`${file.name} is over 25 MB: put it on the grid as a card and name it instead.`, "warn");
        continue;
      }
      const key = ++attachKey;
      const image = file.type.startsWith("image/");
      const item: Attachment = { key, name: file.name || (image ? "pasted picture.png" : "file"), image, preview: image ? URL.createObjectURL(file) : undefined, state: "sending", progress: 0 };
      filesRef.current = [...filesRef.current, item];
      setFiles(filesRef.current);
      const set = (p: Partial<Attachment>) => setFiles((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
      // a pasted picture has no name of its own
      const named = file.name ? file : new File([file], item.name, { type: file.type });
      uploadFile(named, boardId, (f) => set({ progress: f })).then(
        (up) => set({ state: "done", progress: 1, file: up }),
        (e: Error) => set({ state: "failed", error: e.message }),
      );
    }
  };
  const drop = (key: number) =>
    setFiles((l) => {
      const gone = l.find((x) => x.key === key);
      if (gone?.preview) URL.revokeObjectURL(gone.preview);
      return l.filter((x) => x.key !== key);
    });

  const sending = files.some((f) => f.state === "sending");
  const ready = (text.trim() || files.some((f) => f.state === "done")) && !sending;
  const send = (raw: string) => {
    const done = files.filter((f) => f.state === "done" && f.file);
    const t = raw.trim();
    if ((!t && !done.length) || sending) return;
    // a file is named in the ask by its own address on this grid: the server gives the agent the ones it can verify
    const named = done.map((f) => `${f.image ? "!" : ""}[${f.name.replace(/[[\]]/g, "")}](${f.file!.url})`).join("\n");
    const ask = [t || (done.length === 1 ? "Look at this." : "Look at these."), named].filter(Boolean).join("\n\n");
    setText("");
    for (const f of files) if (f.preview) URL.revokeObjectURL(f.preview);
    setFiles([]);
    void tellSeat(seat, ask, sec).then(
      () => toast(`Sent to ${seat.name}`, "agent"),
      (err: Error) => toast(`${seat.name} couldn't take it: ${err.message}`, "bad"),
    );
  };
  const mic = () => {
    if (hearing) return hearing.stop();
    const l = listen({
      heard: setText,
      done: (t) => {
        setHearing(null);
        // spoken words wait in the box: a person reads them before they go (Enter sends)
        setText(t);
        area.current?.focus();
      },
      failed: (m) => {
        setHearing(null);
        toast(m, "bad");
      },
    });
    setHearing(l);
  };

  return (
    <form
      className={`agent-composer${over ? " is-over" : ""}${hearing ? " is-hearing" : ""}`}
      data-agent-composer
      onSubmit={(e) => {
        e.preventDefault();
        send(text);
      }}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        add(e.dataTransfer.files);
      }}
    >
      <div className="agent-composer-box f-paper">
        {files.length > 0 && (
          <ul className="agent-attachments" aria-label="Attached">
            {files.map((f) => (
              <li key={f.key} className={`agent-attachment is-${f.state}${f.image ? " is-image" : ""}`} data-attachment={f.state} data-tip={f.state === "failed" ? f.error : f.name}>
                {f.preview ? <img src={f.preview} alt="" /> : <span className="agent-attachment-name">{f.name}</span>}
                {f.state === "sending" && <span className="agent-attachment-bar" style={{ ["--p" as string]: f.progress }} aria-hidden />}
                {f.state === "failed" && <span className="agent-attachment-failed">Didn't upload</span>}
                <button type="button" className="agent-attachment-x" onClick={() => drop(f.key)} aria-label={`Remove ${f.name}`}>
                  <CloseGlyph size={10} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={area}
          value={text}
          rows={1}
          onChange={(e) => setText(e.target.value)}
          placeholder={hearing ? "Listening…" : over ? "Drop it here" : `Write to ${seat.name}${sec ? `, in ${sec.name}` : ""}…`}
          aria-label={`Write to ${seat.name}`}
          onPaste={(e) => {
            const got = [...e.clipboardData.files];
            if (!got.length) return;
            e.preventDefault();
            add(got);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className="agent-composer-bar">
          <input
            ref={pick}
            type="file"
            multiple
            hidden
            accept="image/*,.pdf,.csv,.txt,.md,.json,.step,.stp,.stl"
            onChange={(e) => {
              if (e.target.files) add(e.target.files);
              e.target.value = "";
            }}
          />
          <button type="button" className="agent-composer-btn" onClick={() => pick.current?.click()} aria-label="Attach pictures or files" data-tip="Attach pictures or files (or drop or paste them)" data-agent-attach>
            <ImageGlyph size={16} />
          </button>
          {voiceAvailable() && (
            <button type="button" className={`agent-composer-btn${hearing ? " is-live" : ""}`} aria-pressed={Boolean(hearing)} onClick={mic} aria-label={hearing ? "Stop listening" : "Speak instead of typing"} data-tip={hearing ? "Stop: your words wait in the box" : "Speak instead of typing"} data-agent-mic>
              <MicGlyph size={16} />
            </button>
          )}
          <span className="agent-composer-hint">{sending ? "Uploading…" : seat.where === "local" ? "Stays on this computer" : `Goes to ${PROVIDER_NAME[seat.provider]}`}</span>
          <button type="submit" className="agent-composer-send" disabled={!ready} aria-label="Send" data-tip="Send" data-kbd="Enter">
            <SendGlyph size={14} />
          </button>
        </div>
      </div>
    </form>
  );
}

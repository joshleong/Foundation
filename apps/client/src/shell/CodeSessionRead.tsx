/**
 * One coding session, read (2026-12-31, Josh: "when we click on an agent in the city, we are able to load the chat
 * session, and details on that, his chain of thought and what he or she is working on"): what it is working on first,
 * then the conversation with its thoughts and its steps, the newest at the foot. Beside a town of sessions, and in the
 * session column on the grid, where a second tab shows its agent in the city. It reads; to answer one, open it in its own app.
 */
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CODE_TOOL_NAME, codeSessionCommand, codeSessionLink, type CodeItem, type CodeSession } from "@foundation/protocol";
import { ErrorCard } from "../components/ErrorCard";
import { openCodeSession, useCodeSessions } from "../lib/codeSessions";
import { rowsOf, type Shows } from "../lib/codeRows";
import { useCodeTranscript, type CodeTranscriptView } from "../lib/codeTranscript";
import { ago } from "../panels/LocalView";
import { openSession, setUi, toast, type SessionTab } from "../state/ui";
import { openT3At } from "../t3/open";
import { renderMarkdown } from "../utils/markdown";
import { ToolMark } from "./toolMarks";
import "./code-session-read.css";

const SHOWS: Record<Shows, string> = { all: "Everything", talk: "What was said", thoughts: "Its thoughts" };
/** steps in a row, of which the last few show */
const FEW = 3;

function Steps({ items }: { items: CodeItem[] }) {
  const [all, setAll] = useState(false);
  const shown = all || items.length <= FEW + 1 ? items : items.slice(-FEW);
  return (
    <div className="s-steps">
      {shown.length < items.length && (
        <button type="button" className="csr-more" onClick={() => setAll(true)}>
          {items.length - shown.length} earlier steps
        </button>
      )}
      {shown.map((s, i) => (
        <div key={i} className={`s-step${s.ok === false ? " is-bad" : s.ok ? " is-ok" : ""}`} data-tip={s.text || undefined}>
          <span className="step-dot" />
          <span className="s-step-name">{s.tool}</span>
          <span className="s-step-detail">{s.text}</span>
        </div>
      ))}
    </div>
  );
}
function Thought({ text }: { text: string }) {
  const [out, setOut] = useState(false);
  const long = text.length > 260;
  return (
    <div className="csr-thought" data-out={out || !long || undefined}>
      <span className="csr-kind">Thought</span>
      <p>{text}</p>
      {long && (
        <button type="button" className="csr-more" aria-expanded={out} onClick={() => setOut(!out)}>
          {out ? "Show less" : "Show the rest"}
        </button>
      )}
    </div>
  );
}

// a town is a good deal to fetch: when the tab is opened
const AgentPlaceView = lazy(() => import("../city/AgentPlaceView").then((m) => ({ default: m.AgentPlaceView })));
export type PlaceView = typeof AgentPlaceView;
/** one picked in the city opens in the city */
let toCity: string | null = null;

export const codeTab = (s: Pick<CodeSession, "tool" | "id">) => `code:${s.tool}/${s.id}`;
/** open one beside the grid: a thread of Foundation's own T3 in T3's page, any other in the session column */
export const readCodeSession = (s: CodeSession) => (s.own ? openT3At(s.id) : openSession({ id: codeTab(s), kind: "code", title: s.title }));
export function CodeSessionColumn({ tab }: { tab: SessionTab }) {
  const { found, off, error } = useCodeSessions(true);
  const s = found?.sessions.find((x) => codeTab(x) === tab.id);
  const close = () => setUi({ session: null });
  if (s) return <CodeSessionRead s={s} onClose={close} closeLabel="Hide" />;
  return (
    <article className="csr" aria-label={tab.title}>
      <header className="csr-head">
        <div className="csr-title">
          <span aria-hidden />
          <h2>{tab.title}</h2>
          <button type="button" className="icon-btn" aria-label="Hide" data-tip="Hide" onClick={close}>
            ✕
          </button>
        </div>
        <p className="csr-dim">{error ?? (off ? "This computer’s sessions aren’t shown just now. Turn them on under Sessions in the side menu." : found ? "This session isn’t on this computer any more, or it is older than 30 days." : "Looking…")}</p>
      </header>
    </article>
  );
}

/** `inTown`: it stands beside the town already */
export function CodeSessionRead({ s, onClose, closeLabel = "Close", inTown }: { s: CodeSession; onClose?: () => void; closeLabel?: string; inTown?: boolean }) {
  return <CodeSessionPage s={s} view={useCodeTranscript(s)} onClose={onClose} closeLabel={closeLabel} Place={inTown ? undefined : AgentPlaceView} />;
}
/** the page itself, from what was read (also on #/design, with a made-up session) */
export function CodeSessionPage({ s, view: { talk, error, earlier }, onClose, closeLabel = "Close", Place, startInCity = false }: { s: CodeSession; view: CodeTranscriptView; onClose?: () => void; closeLabel?: string; Place?: PlaceView | React.ComponentType<React.ComponentProps<PlaceView>>; startInCity?: boolean }) {
  const [inCity, setInCity] = useState(startInCity || toCity === codeTab(s));
  useEffect(() => void (toCity = null), []);
  const [shows, setShows] = useState<Shows>("all");
  const list = useRef<HTMLDivElement>(null);
  // it stays at the foot while one is there, and where one is reading when more comes in above
  const held = useRef({ foot: true, high: 0, first: "" });
  const rows = useMemo(() => rowsOf(talk?.items ?? [], shows), [talk, shows]);
  const first = talk?.items[0] ? `${talk.items[0].at}${talk.items[0].text.slice(0, 40)}` : "";
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const h = held.current;
    if (h.foot) el.scrollTop = el.scrollHeight;
    else if (h.first && h.first !== first) el.scrollTop += el.scrollHeight - h.high;
    held.current = { ...h, high: el.scrollHeight, first };
  }, [rows, first, inCity]);
  const asked = [...(talk?.items ?? [])].reverse().find((i) => i.kind === "user");
  const last = [...(talk?.items ?? [])].reverse().find((i) => i.kind === "tool");
  const link = codeSessionLink(s);
  const command = codeSessionCommand(s);
  const state = s.waiting ? "Waiting for you" : s.working ? "Running" : `Last at work ${ago(s.at)} ago`;
  const done = talk?.plan?.filter((p) => p.status === "done").length ?? 0;
  const thoughts = talk?.items.filter((i) => i.kind === "reasoning").length ?? 0;
  return (
    <article className="csr" data-code-session={`${s.tool}/${s.id}`} aria-label={s.title}>
      <header className="csr-head">
        <div className="csr-title">
          <ToolMark tool={s.tool} size={18} />
          <h2>{s.title}</h2>
          {onClose && (
            <button type="button" className="icon-btn" aria-label={closeLabel} data-tip={closeLabel} onClick={onClose}>
              ✕
            </button>
          )}
        </div>
        <p className="csr-dim">
          <span className={`f-dot ${s.waiting ? "is-warn" : s.working ? "is-agent is-live" : ""}`} aria-hidden /> {[state, s.project, s.worktree ?? s.branch, talk?.model].filter(Boolean).join(" · ")}
        </p>
        <div className="csr-do">
          {link && (
            <button type="button" className="f-pill" onClick={() => void openCodeSession(s).catch((e: Error) => toast(e.message, "bad"))}>
              {link.exact ? `Open in ${CODE_TOOL_NAME[s.tool]}` : `Bring ${CODE_TOOL_NAME[s.tool]} forward`}
            </button>
          )}
          {command && (
            <button type="button" className="f-pill" data-tip={command} onClick={() => void navigator.clipboard?.writeText(command).then(() => toast("Command copied", "ok"), () => toast("Couldn't copy the command", "warn"))}>
              Copy command
            </button>
          )}
          {talk?.pr && (
            <a className="f-pill" href={talk.pr} target="_blank" rel="noopener">
              Pull request
            </a>
          )}
        </div>
        {Place && <CityTabs first="Session" inCity={inCity} onChange={setInCity} />}
      </header>
      {Place && inCity ? (
        <Suspense fallback={<p className="csr-dim csr-coming">Opening the city…</p>}>
          <Place s={s} onPick={(x) => ((toCity = codeTab(x)), readCodeSession(x))} />
        </Suspense>
      ) : (
        <>
      {talk && (asked || talk.plan) && (
        <section className="csr-now" aria-label="Working on">
          <h3>
            {s.working ? "Working on" : "Last worked on"}
            {talk.plan && <small>{done} of {talk.plan.length} done</small>}
          </h3>
          {asked && <p className="csr-asked">{asked.text}</p>}
          {talk.plan && (
            <ol className="plan-steps">
              {talk.plan.map((p, i) => (
                <li key={i} className={`plan-step is-${p.status}${p.status === "active" && s.working ? " is-running" : ""}`}>
                  <span className="plan-box" aria-hidden>
                    {p.status === "done" ? "✓" : ""}
                  </span>
                  <span>{p.text}</span>
                </li>
              ))}
            </ol>
          )}
          {s.working && last && (
            <p className="csr-dim">
              Now: {last.tool}
              {last.text && `, ${last.text}`}
            </p>
          )}
        </section>
      )}
      <div className="csr-shows" role="group" aria-label="What to show">
        {(Object.keys(SHOWS) as Shows[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={shows === k}
            onClick={() => {
              held.current.foot = true;
              setShows(k);
            }}
          >
            {SHOWS[k]}
          </button>
        ))}
      </div>
      <div
        className="csr-list"
        ref={list}
        tabIndex={0}
        aria-label="The conversation"
        onScroll={(e) => {
          const el = e.currentTarget;
          held.current.foot = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {error && <ErrorCard message={error} />}
        {!talk && !error && <p className="csr-dim">Reading the session…</p>}
        {earlier && (
          <button type="button" className="csr-more is-first" onClick={() => void earlier()}>
            Show earlier
          </button>
        )}
        {rows.map((r, i) =>
          r.is === "steps" ? (
            <Steps key={i} items={r.items} />
          ) : r.item.kind === "user" ? (
            <div key={i} className="s-ask">
              {r.item.text}
            </div>
          ) : r.item.kind === "reasoning" ? (
            <Thought key={i} text={r.item.text} />
          ) : r.item.kind === "error" ? (
            <ErrorCard key={i} message={r.item.text} fixed />
          ) : (
            <div key={i} className="s-text note-rendered" dangerouslySetInnerHTML={{ __html: renderMarkdown(r.item.text) }} />
          ),
        )}
        {talk && !rows.length && <p className="csr-dim">{shows === "thoughts" ? `${CODE_TOOL_NAME[s.tool]} keeps none of its thoughts in the open here.` : "Nothing was said here yet."}</p>}
        {talk && talk.sealed > 0 && shows !== "talk" && (
          <p className="csr-dim">
            {thoughts ? `${talk.sealed} more thoughts` : `${talk.sealed} thoughts`} in this stretch are sealed by {CODE_TOOL_NAME[s.tool]} and can’t be read.
          </p>
        )}
      </div>
        </>
      )}
    </article>
  );
}

/** what one reads and where its agent is: the session column's two tabs, and T3's */
export function CityTabs({ first, inCity, onChange }: { first: string; inCity: boolean; onChange: (inCity: boolean) => void }) {
  return (
    <div className="csr-tabs" role="group" aria-label="What to look at">
      <button type="button" aria-pressed={!inCity} onClick={() => onChange(false)}>
        {first}
      </button>
      <button type="button" aria-pressed={inCity} onClick={() => onChange(true)} data-city-tab>
        In the city
      </button>
    </div>
  );
}

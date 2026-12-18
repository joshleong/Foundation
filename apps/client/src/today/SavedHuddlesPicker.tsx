import { useEffect, useId, useRef, useState } from "react";
import { api } from "../lib/api";
import { isPageKind, type BoardRow } from "../lib/grids";

type Choice = Pick<BoardRow, "id" | "name" | "parent" | "kind">;

/** A list of destinations only. The selected Grid's timeline reads its own saves. */
export function SavedHuddlesPicker({ openGrid, sample }: { openGrid(id: string): void; sample?: Choice[] }) {
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useId();
  useEffect(() => {
    if (!expanded) return;
    const close = () => setExpanded(false);
    document.addEventListener("visibilitychange", close);
    window.addEventListener("foundation:boards", close);
    return () => {
      document.removeEventListener("visibilitychange", close);
      window.removeEventListener("foundation:boards", close);
    };
  }, [expanded]);
  return <section className="today-group today-history" aria-label="Saved Huddles" onKeyDown={event => {
    if (!expanded || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    setExpanded(false);
    toggle.current?.focus();
  }}>
    <button type="button" ref={toggle} className="today-row" aria-label="Saved Huddles"
      aria-controls={panel} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M2.3 7a7 7 0 1 1 .3 5M2.3 3.5V7h3.5M9 5v4l2.5 1.5" />
      </svg>
      <span className="today-row-text">
        <span className="today-row-title">Saved Huddles</span>
        <span className="today-row-why">{expanded ? "Choose a Grid to open its timeline." : "Browse by Grid"}</span>
      </span>
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor"
        strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={expanded ? "m3 9 4-4 4 4" : "m3 5 4 4 4-4"} />
      </svg>
    </button>
    <div id={panel} hidden={!expanded}>
      {expanded && <GridChoices sample={sample} onPick={openGrid} />}
    </div>
  </section>;
}

function GridChoices({ sample, onPick }: { sample?: Choice[]; onPick(id: string): void }) {
  const [choices, setChoices] = useState<Choice[] | "loading" | "failed">(sample ?? "loading");
  const [filter, setFilter] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (sample) return;
    // Never fall back to a previous account’s cached names. No per-Grid requests here.
    const ctrl = new AbortController();
    setChoices("loading");
    void api<{ boards: Choice[] }>("/api/boards", {
      signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(10_000)]), cache: "no-store",
    }).then(({ boards }) => {
      if (!ctrl.signal.aborted) setChoices(boards.filter(b => b.id && !isPageKind(b.kind)));
    }).catch(() => {
      if (!ctrl.signal.aborted) setChoices("failed");
    });
    return () => ctrl.abort();
  }, [attempt, sample]);
  if (choices === "loading") return <p className="today-empty" role="status">Finding Grids…</p>;
  if (choices === "failed") return <div className="today-empty" role="status">
    Couldn’t load Grids. <button type="button" className="f-pill" onClick={() => setAttempt(n => n + 1)}>Try again</button>
  </div>;
  if (!choices.length) return <p className="today-empty" role="status">No Grids available.</p>;
  const names = new Map(choices.map(b => [b.id, b.name]));
  const needle = filter.trim().toLocaleLowerCase();
  const matches = choices.filter(b => b.name.toLocaleLowerCase().includes(needle));
  return <>
    {choices.length > 6 && <input type="search" className="today-field" aria-label="Find a Grid"
      placeholder="Find a Grid" value={filter} onChange={e => setFilter(e.target.value)} />}
    <div className="today-history-list">
      {matches.length === 0 && <p role="status" className="today-empty">No matching Grids.</p>}
      {matches.map(({ id, name, parent }) => <button key={id} type="button" className="today-replay" onClick={() => onPick(id)}>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden>
          <rect x="1" y="1" width="12" height="12" rx="2" />
          <path d="M6 1v12m0-6h7" />
        </svg>
        <span className="today-row-text">
          <span className="today-row-title" dir="auto">{name}</span>
          {parent && names.has(parent) && <span className="today-row-why" dir="auto">{names.get(parent)}</span>}
        </span>
        <span className="today-card-more" aria-hidden>›</span>
      </button>)}
    </div>
  </>;
}

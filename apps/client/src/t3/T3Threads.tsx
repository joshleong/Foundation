/**
 * T3's threads, listed densely (2026-12-07, Josh): one line a thread, its status, its title, its pull request's merge
 * mark, where it runs and its age; a second line only when it needs a person or failed. Forks and subagents nest under
 * the thread they came from; older threads fold under one line; a right-click opens, starts a new thread or archives.
 *
 * Two looks, one list (`look`):
 *  - "today": opened over the Today panel, it wears Today's colour coding: each thread's mark is the tinted square of
 *    a Today row (today.css `data-tone`): violet at work, warn waiting, bad failed.
 *  - "grid": opened full, it is a card on the paper like the grids' (carrier head, paper face, hairlines).
 *
 * Presentational over `T3Work` (threads.ts); what it does goes through `actions`, so `#/design` draws it from
 * fixtures. Archiving spends nothing and deletes nothing (T3 keeps the thread in its archive), but changes T3: a
 * viewer gets no archive or new thread (`canWrite`), and the server holds the same line (index.ts).
 */

import { useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { openContextMenu, type MenuItem } from "../components/ContextMenu";
import { ProviderMark, providerOf } from "../characters/providers";
import { prMark, shortAgo, stateWords, threadIds, threadList, toneOf, whereMark, type T3Work, type ThreadNode } from "./threads";
import "./t3threads.css";

export interface T3ThreadsAgent {
  id: string;
  name: string;
  driver?: string;
  where: "cloud" | "local";
  added?: { preset?: string };
}

export interface T3ThreadsActions {
  /** open the thread (T3's page at it) */
  open: (id: string) => void;
  /** T3's page in the person's browser, at the thread */
  openOutside?: (id: string) => void;
  /** T3's page at a new thread: nothing runs until the person sends its first message there */
  startNew?: () => void;
  /** to T3's archive (kept there): one thread, or every older one */
  archive?: (ids: string[]) => void;
}

export function T3Threads({
  work,
  agents,
  computer,
  look,
  openId,
  canWrite,
  actions,
  now = Date.now(),
  head,
}: {
  work: readonly T3Work[];
  agents: readonly T3ThreadsAgent[];
  computer?: string;
  look: "today" | "grid";
  openId?: string | null;
  canWrite: boolean;
  actions: T3ThreadsActions;
  now?: number;
  /** drawn at the right of the list's head (the host's state, a reload) */
  head?: ReactNode;
}) {
  const list = useMemo(() => threadList(work, now), [work, now]);
  const [olderOpen, setOlderOpen] = useState(false);
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const agentOf = (id: string) => agents.find((a) => a.id === id);
  const olderIds = threadIds(list.older);
  const toggle = (id: string) => setFolded((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));

  const menu = (e: MouseEvent, w?: T3Work) => {
    e.preventDefault();
    const items: MenuItem[] = [];
    if (w) {
      items.push({ label: "Open", icon: "↗", action: () => actions.open(w.id) });
      if (actions.openOutside) items.push({ label: "Open in your browser", icon: "⇱", action: () => actions.openOutside!(w.id) });
      if (w.pr) items.push({ label: `Open pull request #${w.pr.number}`, icon: "⑂", action: () => window.open(w.pr!.url, "_blank", "noopener") });
      if (w.branch) items.push({ label: "Copy branch name", icon: "⎘", action: () => void navigator.clipboard?.writeText(w.branch!) });
    }
    if (canWrite && actions.startNew) items.push({ divider: true }, { label: "New thread", icon: "+", action: () => actions.startNew!() });
    if (canWrite && actions.archive) {
      const archiveItems: MenuItem[] = [];
      if (w) archiveItems.push({ label: "Archive", icon: "▭", action: () => actions.archive!([w.id]) });
      if (olderIds.length) archiveItems.push({ label: `Archive older threads (${olderIds.length})`, icon: "▭", action: () => actions.archive!(olderIds) });
      if (archiveItems.length) items.push({ divider: true }, ...archiveItems);
    }
    while (items[0]?.divider) items.shift();
    if (items.length) openContextMenu(e.clientX, e.clientY, items, { kind: w ? "Thread" : "Threads", name: w?.title });
  };

  const row = (n: ThreadNode, depth: number): ReactNode => {
    const w = n.work;
    const agent = agentOf(w.agent);
    const where = whereMark(agent, computer);
    const pr = w.pr ? prMark(w.pr) : null;
    const hasKids = n.children.length > 0;
    // a thread whose children are all subagents at rest starts folded; a press flips it from there
    const foldedAtFirst = !n.live && n.children.every((c) => c.work.parent?.as === "subagent");
    const shut = hasKids && folded.has(w.id) !== foldedAtFirst;
    const second = w.state === "waiting" || w.state === "error";
    const sub = w.parent?.as === "subagent";
    return (
      <li key={w.id} role="none">
        <div
          role="treeitem"
          aria-selected={openId === w.id}
          aria-expanded={hasKids ? !shut : undefined}
          aria-level={depth + 1}
          tabIndex={0}
          className={`t3t-row${openId === w.id ? " is-open" : ""}`}
          data-tone={toneOf(w)}
          data-state={w.state}
          data-t3-thread={w.id}
          style={{ ["--depth" as string]: depth }}
          onClick={() => actions.open(w.id)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") (e.preventDefault(), actions.open(w.id));
            else if (hasKids && (e.key === "ArrowLeft" || e.key === "ArrowRight") && shut !== (e.key === "ArrowLeft")) toggle(w.id);
          }}
          onContextMenu={(e) => menu(e, w)}
          data-tip={`${w.title} · ${agent?.name ?? w.agent} · ${w.model} · ${stateWords(w)}${w.project ? ` · ${w.project}` : ""}`}
        >
          {hasKids ? (
            <button type="button" className="t3t-fold" aria-label={shut ? "Show the threads under it" : "Fold the threads under it"} onClick={(e) => (e.stopPropagation(), toggle(w.id))}>
              <Chevron open={!shut} />
            </button>
          ) : (
            <span className="t3t-fold" aria-hidden />
          )}
          <span className="t3t-mark" aria-label={stateWords(w)} role="img">
            {look === "today" ? <ProviderMark provider={providerOf(agent ?? { name: w.agent })} size={20} /> : <i className="t3t-dot" />}
          </span>
          <span className="t3t-title">
            {sub && <span className="t3t-kind">sub</span>}
            {w.title || "Untitled"}
          </span>
          <span className="t3t-signs">
            {pr && (
              <a className="t3t-pr" data-pr={pr.kind} data-issue={pr.issue} href={w.pr!.url} target="_blank" rel="noopener noreferrer" aria-label={pr.words} data-tip={pr.words} onClick={(e) => e.stopPropagation()}>
                <PrGlyph kind={pr.kind} />#{w.pr!.number}
                {pr.issue && <i className="t3t-pr-issue" aria-hidden />}
              </a>
            )}
            {w.worktree && (
              <span className="t3t-where" data-tip={`Its own worktree${w.branch ? ` on ${w.branch}` : ""}: ${w.worktree}`} aria-label="Its own worktree" role="img">
                <BranchGlyph />
              </span>
            )}
            <span className="t3t-where" data-where={where.model} data-tip={where.words} aria-label={where.words} role="img">
              {where.model === "local" ? <ComputerGlyph /> : <CloudGlyph />}
            </span>
            <time className="t3t-age" dateTime={w.updatedAt}>
              {shortAgo(w.updatedAt, now)}
            </time>
          </span>
          {second && <span className="t3t-why">{w.state === "error" ? (w.error ?? "Its last run failed") : stateWords(w)}</span>}
        </div>
        {hasKids && !shut && (
          <ul role="group" className="t3t-kids">
            {n.children.map((c) => row(c, depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  const count = work.length;
  return (
    <section className="t3t" data-look={look} data-t3-threads onContextMenu={(e) => e.target === e.currentTarget && menu(e)}>
      <header className="t3t-head" onContextMenu={(e) => menu(e)}>
        <b>Threads</b>
        <span className="t3t-count">{count}</span>
        <span className="t3t-head-end">
          {head}
          {canWrite && actions.startNew && (
            <button type="button" className="top-btn t3t-new" onClick={() => actions.startNew!()} aria-label="New thread" data-tip="New thread: T3's page opens at it, and nothing runs until you send" data-t3-new>
              +
            </button>
          )}
        </span>
      </header>
      {count === 0 ? (
        <p className="t3t-empty">No threads yet. An agent you ask gets one, named for what it was asked.</p>
      ) : (
        <ul role="tree" aria-label="T3's threads" className="t3t-list">
          {list.pinned.length > 0 && <li role="none" className="t3t-group">Pinned</li>}
          {list.pinned.map((n) => row(n, 0))}
          {list.pinned.length > 0 && list.recent.length > 0 && <li role="none" className="t3t-group">Recent</li>}
          {list.recent.map((n) => row(n, 0))}
          {list.older.length > 0 && (
            <li role="none">
              <button type="button" className="t3t-older" aria-expanded={olderOpen} onClick={() => setOlderOpen((o) => !o)} onContextMenu={(e) => menu(e)} data-t3-older>
                <Chevron open={olderOpen} />
                Older
                <span className="t3t-count">{olderIds.length}</span>
              </button>
              {olderOpen && (
                <ul role="group" className="t3t-kids is-older">
                  {list.older.map((n) => row(n, 0))}
                </ul>
              )}
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

const G = { width: 12, height: 12, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

function Chevron({ open }: { open: boolean }) {
  return (
    <svg {...G} width={10} height={10} className={`t3t-chev${open ? " is-open" : ""}`}>
      <path d="m6 4 4 4-4 4" />
    </svg>
  );
}

/** a pull request's glyph, after the shape every git host draws: open (a branch into a line), merged (two joined), closed (crossed) */
function PrGlyph({ kind }: { kind: "open" | "draft" | "merged" | "closed" | "linked" }) {
  if (kind === "merged")
    return (
      <svg {...G}>
        <circle cx="4.5" cy="3.5" r="1.6" />
        <circle cx="4.5" cy="12.5" r="1.6" />
        <circle cx="11.5" cy="8.5" r="1.6" />
        <path d="M4.5 5.1v5.8M4.5 5.5c0 2 2.5 3 5.4 3" />
      </svg>
    );
  return (
    <svg {...G} strokeDasharray={kind === "draft" ? "2 1.6" : undefined}>
      <circle cx="4.5" cy="3.5" r="1.6" />
      <circle cx="4.5" cy="12.5" r="1.6" />
      <circle cx="11.5" cy="12.5" r="1.6" />
      <path d="M4.5 5.1v5.8" />
      {kind === "closed" ? <path d="m9.8 3 3.4 3.4m0-3.4L9.8 6.4" /> : <path d="M11.5 10.9V6.5a2 2 0 0 0-2-2H7.5m1.6-1.6L7.5 4.5l1.6 1.6" />}
    </svg>
  );
}

function BranchGlyph() {
  return (
    <svg {...G}>
      <circle cx="4.5" cy="3.5" r="1.6" />
      <circle cx="4.5" cy="12.5" r="1.6" />
      <circle cx="11.5" cy="5.5" r="1.6" />
      <path d="M4.5 5.1v5.8M11.5 7.1c0 2.4-2 3-7 3.8" />
    </svg>
  );
}

function ComputerGlyph() {
  return (
    <svg {...G}>
      <rect x="2" y="3" width="12" height="8" rx="1.3" />
      <path d="M6 14h4M8 11v3" />
    </svg>
  );
}

function CloudGlyph() {
  return (
    <svg {...G}>
      <path d="M4.6 12.5h7a2.9 2.9 0 0 0 .4-5.8 4 4 0 0 0-7.7.9 2.5 2.5 0 0 0 .3 4.9Z" />
    </svg>
  );
}

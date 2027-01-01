/**
 * The side menu's Sessions. Since 2026-12-24 Foundation's own line lists every tool's sessions (CodeSessions.tsx) in
 * place of *By project* below, which Foundation Beta keeps, and T3's threads stand under it. As it was (2026-12-09, Josh: "T3 Sessions should also be replicated in the left panel as well, and
 * start collapsed in T3 if the left panel was the place that opened up the T3 Client … I like its project based
 * hierarchy, I just need to bring in more of the sessions from other agents and clients").
 *
 * Two lists, one place:
 *  - **T3**: Foundation's own T3's threads, the server's or this app's own (lib/t3.ts; t3/T3Threads.tsx: nested, older ones folded, a right-click to archive or
 *    start one). A press opens T3's tool at that thread with T3's own thread sidebar folded: this list is already it.
 *  - **By project**: every session on this computer, gathered by the repository it works in (the This computer grid,
 *    server localdev.ts): Claude Code in the desktop app and the CLI, T3 threads (Foundation's and Vision Code's),
 *    each project with its branch, its GitHub and how many are at work. A thread of Foundation's T3 opens in T3; any
 *    other opens the This computer grid, where its project is a section.
 *
 * Reads only. The project list is the grid's (members-only: the admin who connected it), asked every 15 s while shown.
 */

import { useEffect, useMemo, useState } from "react";
import { LOCAL_GRID_ID, type LocalProject, type LocalSession } from "@foundation/protocol";
import { api } from "../lib/api";
import { archiveT3, openingT3, useT3 } from "../lib/t3";
import { toast } from "../state/ui";
import { openT3At } from "../t3/open";
import { T3Threads } from "../t3/T3Threads";
import { placeOf } from "../t3/look";
import type { T3Work } from "../t3/threads";
import { T3Glyph } from "./glyphs";
import { LocalConnect, ago } from "../panels/LocalView";
import { FLOWFORM } from "../backend/line";
import { CodeSessions } from "./CodeSessions";
import "./side-sessions.css";

interface Sessions {
  connected: boolean;
  projects: LocalProject[];
}

const SOURCE_WORD: Record<LocalSession["source"], string> = { "claude-desktop": "Claude desktop", "claude-cli": "Claude Code", t3: "T3" };

function useSessions(live: boolean): [Sessions | null, string | null] {
  const [s, set] = useState<Sessions | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!live) return;
    let gone = false;
    const ask = () =>
      void api<Sessions>("/api/local/sessions")
        .then((r) => !gone && (set(r), setErr(null)))
        .catch((e: Error) => !gone && setErr(e.message));
    ask();
    const t = setInterval(ask, 15_000);
    return () => {
      gone = true;
      clearInterval(t);
    };
  }, [live]);
  return [s, err];
}

function SessionRow({ s, onOpenGrid }: { s: LocalSession; onOpenGrid(id: string): void }) {
  const open = () => (s.source === "t3" && s.own ? openT3At(s.id) : onOpenGrid(LOCAL_GRID_ID));
  const word = s.state === "working" ? "working" : s.state === "waiting" ? "waiting" : s.state === "error" ? "failed" : ago(s.at);
  return (
    <li>
      <button
        type="button"
        className="ss-row"
        data-state={s.state}
        data-source={s.source}
        onClick={open}
        data-tip={`${s.title} · ${SOURCE_WORD[s.source]}${s.agent ? ` · ${s.agent}` : ""}${s.branch ? ` · ⑂ ${s.branch}` : ""}${s.recap ? `\n${s.recap}` : ""}`}
        data-ss-session={s.id}
      >
        <span className="ss-mark" aria-hidden>
          {s.source === "t3" ? <T3Glyph size={11} /> : <span className="ss-claude">✳</span>}
        </span>
        <span className="ss-title">{s.title}</span>
        {s.pr && <span className="ss-pr">#{s.pr.number}</span>}
        <span className={`ss-state is-${s.state}`}>
          {s.state === "working" && <span className="f-dot is-agent is-live" aria-hidden />}
          {word}
        </span>
      </button>
    </li>
  );
}

function ProjectGroup({ p, onOpenGrid }: { p: LocalProject; onOpenGrid(id: string): void }) {
  const working = p.sessions.filter((s) => s.state === "working" || s.state === "waiting").length;
  const [open, setOpen] = useState(working > 0);
  return (
    <li className="ss-project" data-ss-project={p.key}>
      <div className="ss-project-head">
        <button type="button" className="ss-project-name" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-tip={p.path}>
          <span className={`ss-fold${open ? " is-open" : ""}`} aria-hidden />
          <b>{p.name}</b>
          {p.git?.branch && <span className="ss-branch">⑂ {p.git.branch}</span>}
        </button>
        {working > 0 && <span className="ss-count" data-tip={`${working} at work or waiting`}>{working}</span>}
        {p.git?.remote && (
          <a className="ss-remote" href={p.git.remote} target="_blank" rel="noreferrer noopener" data-tip={`${p.git.remote.replace(/^https:\/\//, "")} ↗`} aria-label={`${p.name} on the web`}>
            ↗
          </a>
        )}
      </div>
      {open && (
        <ul className="ss-list">
          {p.sessions.map((s) => (
            <SessionRow key={`${s.source}:${s.id}`} s={s} onOpenGrid={onOpenGrid} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function SideSessions({ live, onOpenGrid, canWrite }: { live: boolean; onOpenGrid(id: string): void; canWrite: boolean }) {
  const { where, state: t3, host } = useT3(live);
  const [sessions, err] = useSessions(live && FLOWFORM);
  useEffect(() => {
    if (live) openingT3();
  }, [live, where]);
  const work = (host?.work ?? []) as unknown as T3Work[];
  const agents = useMemo(() => (host?.agents ?? []).map((a) => ({ id: a.id, name: a.name, driver: a.driver, where: a.where ?? "local", added: a.added })), [host]);
  const look = placeOf();
  // in the app it is this person's own, whatever they may do on the grid
  const may = canWrite || where === "app";
  const archive = (ids: string[]) =>
    void archiveT3(ids).catch((e: Error) => toast(e.message, "bad"));
  return (
    <div className="side-sessions" data-side-sessions>
      {!FLOWFORM && <CodeSessions live={live} onOpenGrid={onOpenGrid} />}
      <div className="pane-eyebrow ss-eyebrow">
        <span>{FLOWFORM ? "T3" : "T3 in Foundation"}</span>
        <button type="button" className="ss-open" onClick={() => openT3At()} data-tip={t3 === "running" ? "T3's page, its thread list folded" : "Open T3: start it there"}>
          {t3 === "running" ? "Open" : t3 === "starting" ? "Starting…" : "Start"}
        </button>
      </div>
      {t3 === "running" && work.length > 0 ? (
        <T3Threads
          work={work}
          agents={agents}
          look={look}
          canWrite={may}
          actions={{ open: (id) => openT3At(id), startNew: may ? () => openT3At() : undefined, archive: may ? archive : undefined }}
        />
      ) : (
        <p className="pane-empty ss-empty">{t3 === "running" ? "No threads in T3 yet. Ask an agent from a section, or start one in T3." : t3 === "error" ? `T3 stopped: ${host?.detail ?? "no reason given"}` : t3 === "starting" ? "T3 is starting. Its threads list here in a moment." : where ? "T3 is off. Its threads list here once a person starts it." : "T3 runs on a person’s own computer. Open Foundation’s desktop app to have it here."}</p>
      )}

      {FLOWFORM && (
        <>
          <div className="pane-eyebrow ss-eyebrow">
            <span>By project</span>
            {sessions?.connected && (
              <button type="button" className="ss-open" onClick={() => onOpenGrid(LOCAL_GRID_ID)} data-tip="The This computer grid: each project a section, with its preview, sessions and changes">
                Grid
              </button>
            )}
          </div>
          {err ? (
            <p className="pane-empty ss-empty">{err}</p>
          ) : !sessions ? (
            <p className="pane-empty ss-empty">Looking…</p>
          ) : !sessions.connected ? (
            <div className="ss-connect">
              <p className="pane-empty ss-empty">Claude Code's sessions, Vision Code's and T3's, gathered by the repository each works in, once an admin connects this computer.</p>
              <LocalConnect onOpen={onOpenGrid} />
            </div>
          ) : sessions.projects.length === 0 ? (
            <p className="pane-empty ss-empty">No sessions on this computer in the last few days.</p>
          ) : (
            <ul className="ss-projects">
              {sessions.projects.map((p) => (
                <ProjectGroup key={p.key} p={p} onOpenGrid={onOpenGrid} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

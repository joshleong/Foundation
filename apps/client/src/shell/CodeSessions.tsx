/**
 * Every coding session on this computer (2026-12-24, Josh: "I do so much coding still in Claude Code, I'd like to move
 * some of those sessions over to this panel as well, to keep track … Codex, Claude, Antigravity and Devin in there as
 * well, with the appropriate icons"): what is at work first, then by project, each row wearing its tool's mark. The
 * tools stand over the list as marks that narrow it. Reads only.
 *
 * A press reads the session here, beside the grid (2026-12-31, Josh: "open the session instead of claude when I click on
 * that in foundation, but give me the option to open the session in claude"); the arrow on its row opens its own app.
 */

import { useState } from "react";
import { CODE_TOOL_NAME, LOCAL_GRID_ID, byProject, codeSessionCommand, codeSessionLink, type CodeProject, type CodeSession, type CodeSessions as Found, type CodeTool } from "@foundation/protocol";
import { appReads, openCodeSession, useCodeSessions } from "../lib/codeSessions";
import { openContextMenu, type MenuItem } from "../components/ContextMenu";
import { toast, useUi } from "../state/ui";
import { LocalConnect, ago } from "../panels/LocalView";
import { ChevronGlyph } from "./SpaceGlyph";
import { codeTab, readCodeSession } from "./CodeSessionRead";
import { ToolMark } from "./toolMarks";
import "./side-sessions.css";

/** how many of a project's sessions show before the rest are asked for */
const FEW = 5;
const DAY = 86_400_000;

const copy = (text: string, what: string) => void navigator.clipboard?.writeText(text).then(() => toast(`${what} copied`, "ok"), () => toast(`Couldn't copy the ${what.toLowerCase()}`, "warn"));
const open = (s: CodeSession) => void openCodeSession(s).catch((e: Error) => toast(e.message, "bad"));

function openWords(s: CodeSession): string {
  const link = codeSessionLink(s);
  if (!link) return "";
  if (link.exact) return `Opens in ${CODE_TOOL_NAME[s.tool]}`;
  if (s.tool === "devin") return "Opens its folder in Devin, which asks first; it has no link to one session";
  return s.tool === "t3" ? "Brings T3 Code forward; it has no link to one thread" : "Brings Antigravity forward; it has no link to one session";
}

function menuOf(s: CodeSession): MenuItem[] {
  const command = codeSessionCommand(s);
  const folder = s.folder ?? s.root;
  const link = codeSessionLink(s);
  return [
    { icon: "¶", label: "Open it here", action: () => readCodeSession(s) },
    ...(link ? [{ icon: "↗", label: link.exact ? `Open in ${CODE_TOOL_NAME[s.tool]}` : s.tool === "t3" ? "Open T3 Code" : s.tool === "devin" ? "Open its folder in Devin" : "Open Antigravity", action: () => open(s) }] : []),
    ...(command ? [{ icon: "⌘", label: "Copy the command to carry it on", hint: command, action: () => copy(command, "Command") }] : []),
    ...(folder ? [{ icon: "⧉", label: "Copy its folder", hint: folder, action: () => copy(folder, "Folder") }] : []),
  ];
}

export function CodeRow({ s, project = false, onOpen = readCodeSession }: { s: CodeSession; project?: boolean; onOpen?(s: CodeSession): void }) {
  const state = s.waiting ? "waiting" : s.working ? "working" : "idle";
  const here = useUi().session === codeTab(s);
  const link = s.own ? null : codeSessionLink(s);
  return (
    <li className="ss-item">
      <button
        type="button"
        className="ss-row"
        data-state={state}
        data-source={s.tool}
        data-ss-session={s.id}
        aria-current={here || undefined}
        onClick={() => onOpen(s)}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!s.own) openContextMenu(e.clientX, e.clientY, menuOf(s), { kind: CODE_TOOL_NAME[s.tool], name: s.title, el: e.currentTarget });
        }}
        aria-label={`${s.title}, ${CODE_TOOL_NAME[s.tool]}, ${s.project}, ${state === "idle" ? ago(s.at) : state}`}
        data-tip={[s.title, s.project, s.worktree ?? s.branch].filter(Boolean).join(" · ")}
      >
        <span className="ss-mark" aria-hidden>
          <ToolMark tool={s.tool} />
        </span>
        <span className="ss-title">{s.title}</span>
        {project && s.project && <span className="ss-in">{s.project}</span>}
        {state === "idle" ? <span className="ss-state">{ago(s.at)}</span> : <span className={`f-dot ${state === "waiting" ? "is-warn" : "is-agent is-live"}`} aria-hidden />}
      </button>
      {link && (
        <button type="button" className="ss-out" onClick={() => open(s)} aria-label={`${openWords(s)}: ${s.title}`} data-tip={openWords(s)}>
          ↗
        </button>
      )}
    </li>
  );
}

function Project({ p, start, onOpen }: { p: CodeProject; start: boolean; onOpen?(s: CodeSession): void }) {
  const [out, setOut] = useState(start);
  const [all, setAll] = useState(false);
  const rows = all ? p.sessions : p.sessions.slice(0, FEW);
  return (
    <li className="ss-project" data-ss-project={p.key}>
      <button type="button" className="ss-project-name" aria-expanded={out} onClick={() => setOut((o) => !o)} data-tip={p.root || undefined}>
        <span className={`grid-caret${out ? " is-open" : ""}`} aria-hidden>
          <ChevronGlyph />
        </span>
        <b>{p.name}</b>
        {!out && p.working > 0 && <span className="f-dot is-agent is-live" aria-hidden />}
        <span className="pane-when">{p.sessions.length}</span>
      </button>
      {out && (
        <ul className="ss-list">
          {rows.map((s) => (
            <CodeRow key={`${s.tool}:${s.id}`} s={s} onOpen={onOpen} />
          ))}
          {p.sessions.length > FEW && (
            <li>
              <button type="button" className="ss-row ss-more" onClick={() => setAll((a) => !a)}>
                {all ? "Show fewer" : `${p.sessions.length - FEW} more`}
              </button>
            </li>
          )}
        </ul>
      )}
    </li>
  );
}

/** the list itself, from what was found (also on #/design, with made-up sessions) */
export function CodeSessionList({ found, onOpen, now = Date.now() }: { found: Found; onOpen?(s: CodeSession): void; now?: number }) {
  const [only, setOnly] = useState<CodeTool | null>(null);
  const tools = found.sources.filter((s) => s.found);
  const shown = only ? found.sessions.filter((s) => s.tool === only) : found.sessions;
  const busy = shown.filter((s) => s.working || s.waiting);
  const projects = byProject(shown);
  const bad = tools.filter((t) => t.note && (!only || t.tool === only));
  return (
    <>
      {tools.length > 1 && (
        <div className="ss-tools" role="group" aria-label="Whose sessions">
          {tools.map(({ tool }) => {
            const n = found.sessions.filter((s) => s.tool === tool).length;
            return (
              <button key={tool} type="button" className="ss-tool" aria-pressed={only === tool} aria-label={`Only ${CODE_TOOL_NAME[tool]}, ${n}`} data-tip={`${CODE_TOOL_NAME[tool]} · ${n} in the last 30 days${only === tool ? " · press again for every tool" : ""}`} onClick={() => setOnly(only === tool ? null : tool)} data-ss-tool={tool}>
                <ToolMark tool={tool} size={15} />
                <span>{n}</span>
              </button>
            );
          })}
        </div>
      )}
      {bad.map((t) => (
        <p key={t.tool} className="pane-empty ss-empty">
          {CODE_TOOL_NAME[t.tool]}: {t.note}
        </p>
      ))}
      {busy.length > 0 && (
        <section aria-label="At work">
          <div className="pane-eyebrow ss-eyebrow">
            <span>At work</span>
            <span className="pane-when">{busy.length}</span>
          </div>
          <ul className="ss-list is-flat">
            {busy.map((s) => (
              <CodeRow key={`${s.tool}:${s.id}`} s={s} project onOpen={onOpen} />
            ))}
          </ul>
        </section>
      )}
      <section aria-label="By project">
        <div className="pane-eyebrow ss-eyebrow">
          <span>By project</span>
          {projects.length > 0 && <span className="pane-when">{projects.length}</span>}
        </div>
        {projects.length ? (
          <ul className="ss-projects">
            {projects.map((p, i) => (
              <Project key={`${only ?? ""}${p.key}`} p={p} start={i < 3 && now - p.at < DAY} onOpen={onOpen} />
            ))}
          </ul>
        ) : (
          <p className="pane-empty ss-empty">No {only ? `${CODE_TOOL_NAME[only]} ` : ""}sessions on this computer in the last 30 days.</p>
        )}
      </section>
    </>
  );
}

export function CodeSessions({ live, onOpenGrid }: { live: boolean; onOpenGrid(id: string): void }) {
  const { found, off, error, show } = useCodeSessions(live);
  if (off === "app")
    return (
      <div className="ss-start">
        <p className="pane-empty ss-empty">Your Claude Code, Codex, Antigravity, Devin and T3 sessions, read from this computer and shown only here. Nothing is sent to the server.</p>
        <button type="button" className="f-pill is-accent" onClick={() => show(true)}>
          Show sessions
        </button>
      </div>
    );
  if (off === "server")
    return (
      <div className="ss-connect">
        <p className="pane-empty ss-empty">Your Claude Code, Codex, Antigravity, Devin and T3 sessions list here once an admin connects this computer.</p>
        <LocalConnect onOpen={onOpenGrid} />
      </div>
    );
  return (
    <>
      {error && <p className="pane-empty ss-empty">{error}</p>}
      {!found ? (
        !error && <p className="pane-empty ss-empty">Looking…</p>
      ) : (
        <>
          <CodeSessionList found={found} />
          <div className="ss-foot">
            {appReads() ? (
              <button type="button" className="ss-open" onClick={() => show(false)} data-tip="Stops reading them on this computer">
                Hide sessions
              </button>
            ) : (
              <button type="button" className="ss-open" onClick={() => onOpenGrid(LOCAL_GRID_ID)} data-tip="The This computer grid: each project a section, with its preview, sessions and changes">
                This computer's grid
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}

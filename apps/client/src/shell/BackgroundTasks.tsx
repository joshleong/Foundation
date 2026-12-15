/**
 * T3 sessions, at the foot of the agents panel's Activity tab (2026-12-09, Josh: "T3 Sessions can show up as the
 * representation of agents in the council, that is one representation of an agent … in a given T3 session"; and
 * "I'm not sure what the difference between background and At work is": the Background tab is gone, and the server's
 * own agents it listed a second time are the Activity list above this). Each row is one agent at work in one T3
 * session: who, on what, how it stands, with Open and Stop. T3 itself is its own tool (the T3 button in the top bar),
 * not a part of this panel: while it is off, or has no sessions, this says nothing.
 */

import { useEffect } from "react";
import { api } from "../lib/api";
import { refreshAvailable, useAvailable } from "../lib/agentsAvailable";
import { ProviderMark, providerOf } from "../characters/providers";
import { setUi, toast, useUi } from "../state/ui";
import { ago } from "./SidePane";

const WORD = { working: "working", waiting: "waiting for a person", idle: "at rest", error: "hit a problem" } as const;

export function BackgroundTasks() {
  const ui = useUi();
  const { host, t3 } = useAvailable();
  useEffect(() => {
    void refreshAvailable();
    const t = setInterval(() => void refreshAvailable(), 3000);
    return () => clearInterval(t);
  }, []);
  const said = (e: unknown) => toast((e as Error).message, "bad");
  const openT3 = (thread?: string) =>
    void api<{ url: string }>("/api/t3host/open", { method: "POST", json: thread ? { thread } : {} })
      .then((r) => window.open(r.url, "_blank", "noopener"))
      .catch(said);
  const work = host?.work ?? [];
  const viewer = ui.role === "viewer";
  if (t3 !== "running" || work.length === 0) return <div className="bg-tasks" data-bg-tasks="none" hidden />;
  return (
    <div className="bg-tasks" data-bg-tasks>
      <section className="bg-group">
        <header className="bg-head">
          <b>T3 sessions</b>
          <span className="bg-state">
            {work.length} agent{work.length === 1 ? "" : "s"} in T3 {host?.version ?? ""}
          </span>
          <button type="button" className="f-pill bg-open" onClick={() => setUi({ tool: "t3" })} data-tip="T3 is its own tool: its threads, diffs and sign-ins">
            Open T3
          </button>
        </header>
        {work.map((w) => {
          const agent = host?.agents.find((a) => a.id === w.agent);
          return (
            <div key={w.id} className={`bg-task is-${w.state}`} data-bg-task={w.id}>
              <ProviderMark provider={providerOf(agent ?? { name: w.agent })} where={agent?.where} size={22} />
              <div className="bg-task-text">
                <b>{w.title || "Untitled session"}</b>
                <span>
                  {agent?.name ?? w.agent} · {w.model} · {WORD[w.state]} · {ago(Date.parse(w.updatedAt) || Date.now())} ago
                </span>
              </div>
              <span className="bg-task-acts">
                <button type="button" className="crew-row-btn" onClick={() => openT3(w.id)}>
                  Open
                </button>
                {!viewer && (w.state === "working" || w.state === "waiting") && (
                  <button type="button" className="crew-row-btn is-stop" onClick={() => void api(`/api/t3host/threads/${encodeURIComponent(w.id)}/stop`, { method: "POST" }).then(() => refreshAvailable()).catch(said)}>
                    Stop
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </section>
    </div>
  );
}

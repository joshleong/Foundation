import { useEffect, useState } from "react";
import { loadAgentDirectory } from "./model";
import { AgentFigure } from "./AgentFigure";
import "./listener.css";

export function ListenerSetting({ name, options, onChange }: {
  name?: string;
  options?: string[];
  onChange(name: string | null): Promise<unknown>;
}) {
  const [agents, setAgents] = useState(options);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (options || name) return;
    let here = true;
    void loadAgentDirectory(true).then((all) => {
      if (here) setAgents(all.filter((a) => a.state === "ready" && a.host === "foundation" && a.kind !== "crew").map((a) => a.name));
    }, () => { if (here) setError("Couldn’t load agents. Reopen this menu to try again."); });
    return () => { here = false; };
  }, [options, name]);

  const choose = async (next: string | null) => {
    setSaving(true);
    setError("");
    try {
      await onChange(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <div className="chat-pop-head">Agent for my questions</div>
      <p className="chat-pop-note">
        End a new channel message with <strong>?</strong> to ask this agent in a thread. It sees recent messages and may incur charges. An @mention takes priority.
      </p>
      {name ? (
        <button type="button" className="chat-menu-item chat-listener-off" disabled={saving} onClick={() => void choose(null)}>
          <span>{name} is listening</span>
          Turn off
        </button>
      ) : agents?.length ? (
        <div className="chat-listener-picker" role="group" aria-label="Agent for my questions">
          {agents.map((agent) => (
            <button key={agent} type="button" className="chat-menu-item" disabled={saving} onClick={() => void choose(agent)} aria-label={`Let ${agent} listen`}>
              <AgentFigure name={agent} size={20} />
              <span>{agent}</span>
            </button>
          ))}
        </div>
      ) : !error && <p className="chat-pop-note">{agents ? "No Foundation agents are ready." : "Looking for agents…"}</p>}
      {error && <p className="chat-pop-note" role="alert">{error}</p>}
      <div className="chat-pop-rule" />
    </>
  );
}

import { useRef, useState, type FormEvent } from "react";
import { uid, type CouncilRole } from "@foundation/protocol";
import { RolePicker } from "../characters/CouncilSession";
import type { AvailableAgent } from "../lib/posted";
import { OPEN_SERVER_PANEL } from "../server/info";
import { GuideCard } from "./GuideCard";

export function AgentServers() {
  return (
    <button type="button" className="f-pill" data-agent-servers onClick={() => window.dispatchEvent(new Event(OPEN_SERVER_PANEL))}>
      Open servers
    </button>
  );
}

export const LOCAL_CLAUDE = "To use Claude Code, choose This computer in the server panel. Your local server has its own grids.";
export const COUNCIL_UPDATE = "This shared server can show the council. It needs an update before you can add agents.";

interface SharedAgentProps {
  place: string;
  placeName: string;
  providers: Pick<AvailableAgent, "key" | "name">[];
  onAdd?: (agent: string, seat: { alias: string; role: CouncilRole; request_id: string }) => Promise<void>;
}

export function SharedAgentForm({ place, placeName, providers, onAdd }: SharedAgentProps) {
  const [role, setRole] = useState<CouncilRole>("builder");
  const [submission, setSubmission] = useState<"adding" | Error | null>(null);
  const busy = submission === "adding";
  const request = useRef<string | null>(null);
  const changed = () => {
    request.current = null;
    setSubmission(null);
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !onAdd) return;
    const fields = new FormData(event.currentTarget);
    setSubmission("adding");
    request.current ??= uid("seat");
    try {
      await onAdd(String(fields.get("provider")), { role, alias: String(fields.get("name")), request_id: request.current });
      setSubmission(null);
    } catch (e) {
      setSubmission(e instanceof Error ? e : new Error("Check your connection and try again."));
    }
  };
  return (
    <form className="add-agent" data-shared-add data-add-agent data-add-place={place} onChange={changed} onSubmit={submit}>
      <p className="add-lede">
        Add a seat to the council of <b>{placeName}</b>. Everyone on the grid can see it. This server can’t run agents.
      </p>
      <label className="t3-field">
        Provider
        <select name="provider" disabled={busy} data-add-provider>
          {providers.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
        </select>
      </label>
      <label className="t3-field">
        Name
        <input type="text" name="name" maxLength={40} autoComplete="off" placeholder="Let Foundation choose" disabled={busy} data-add-alias />
      </label>
      <div className="t3-field" data-add-role>
        Role
        <RolePicker value={role} onPick={(next) => { changed(); setRole(next); }} disabled={busy} />
      </div>
      {submission instanceof Error && <GuideCard guide={{ tone: "error", title: "Couldn’t add the seat", body: submission.message }} onDismiss={() => setSubmission(null)} />}
      <div className="t3-add-foot">
        <button type="submit" className="f-pill is-accent" disabled={busy} data-add-submit>
          {busy ? "Adding…" : "Add to council"}
        </button>
      </div>
      <div className="add-others">
        <p className="add-note">{LOCAL_CLAUDE}</p>
        <div><AgentServers /></div>
      </div>
    </form>
  );
}

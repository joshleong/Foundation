import { useEffect, useRef, useState, type FormEvent } from "react";
import { GRID_PLACE, ROLES, uid, type CouncilRole } from "@foundation/protocol";
import { Avatar } from "../characters/Avatar";
import { ProviderMark, providerOf } from "../characters/providers";
import { meetingSeats, starterCharacters, useRoster, type RosterCharacter } from "../characters/roster";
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
  members: { place: string; id: string; name: string; role: CouncilRole; home?: string }[];
  onPick: (place: string, id: string) => void;
  onAdd?: (agent: string, seat: { alias: string; role: CouncilRole; request_id: string }) => Promise<void>;
}

const roles = [
  ["lead", "Set the direction"],
  ["challenger", "Test assumptions"],
  ["builder", "Make the first draft"],
  ["reviewer", "Check the work"],
] as const;

function RoleDrawing({ role }: { role: CouncilRole }) {
  return <svg viewBox="0 0 36 36" width="32" height="32" aria-hidden fill="none"
    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    {role === "lead" && <>
      <ellipse cx="17" cy="29" rx="12" ry="3" fill="currentColor" fillOpacity=".08" />
      <path d="M11 28V5m0 2C17 2 22 11 29 6l-3 6 3 5c-7 5-12-4-18 1" fill="currentColor" fillOpacity=".16" />
    </>}
    {role === "challenger" && <>
      <path d="M23 23H12l-6 5v-7c-6-6-2-16 7-16h9c7 0 11 6 9 12" fill="currentColor" fillOpacity=".12" />
      <path d="M14 12a3.6 3.6 0 1 1 5.5 3c-1.5 1-2 1.7-2 3M17.5 20v.1M23 26h3l4 4v-5a5 5 0 0 0 2-5" />
    </>}
    {role === "builder" && <>
      <path d="m5 12 13-7 13 7-13 7Z" fill="currentColor" fillOpacity=".2" />
      <path d="m5 12 0 13 13 7 13-7V12M18 19v13m-6-16.8 13-6.5M5 19l13 7 13-7" />
    </>}
    {role === "reviewer" && <>
      <circle cx="15" cy="15" r="11" fill="currentColor" fillOpacity=".12" />
      <path d="m10 15 3 3 7-7m3 12 7 7" strokeWidth="2" />
    </>}
  </svg>;
}

export function MemberRoles({ value, change, busy }: {
  value: CouncilRole; change: (role: CouncilRole) => void; busy?: boolean;
}) {
  return <fieldset className="member-choices member-roles" data-add-role disabled={busy}>
    <legend>Role</legend>
    {roles.map(([key, caption]) => <label key={key}>
      <input type="radio" data-role-pick={key} name="role" value={key} checked={key === value} aria-checked={key === value} onChange={() => change(key)} />
      <RoleDrawing role={key} />
      <span><b>{ROLES[key].label}</b><small>{caption}</small></span>
    </label>)}
  </fieldset>;
}

function MemberPortrait({ name, named }: { name: string; named: boolean }) {
  const roster = useRoster();
  const [fallback, set] = useState<RosterCharacter[]>([]);
  useEffect(() => {
    if (!roster.characters.length) void starterCharacters().then(set, () => {});
  }, [roster.characters.length]);
  const source = roster.characters.length ? roster : { ...roster, characters: fallback };
  const face = meetingSeats(source, [...new Set([...Object.keys(source.avatars), name])])[name];
  return <div className="member-portrait" data-named={named} aria-hidden>
    <svg viewBox="0 0 176 88" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="m40 34-7-5m10 15-15 1m16 8-5 5m94-23 7-6m-6 16 13 1m-14 7 5 6" />
      <path fill="currentColor" stroke="none" d="M118 6q0 8 7 8-7 0-7 8 0-8-7-8 7 0 7-8Z" />
    </svg>
    {face && <Avatar character={face} mood="idle" framing="bust" still />}
  </div>;
}

export function SharedAgentForm({ place, placeName, providers, members, onPick, onAdd }: SharedAgentProps) {
  const [role, setRole] = useState<CouncilRole>("builder");
  const [choice, choose] = useState(providers[0]?.key);
  const provider = providers.find(p => p.key === choice) ?? providers[0];
  const [name, setName] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const alias = name.trim().replace(/\s+/gu, " ");
  const existing = members.find(m => m.name.toLowerCase() === alias.toLowerCase());
  const [submission, setSubmission] = useState<"adding" | Error | null>(null);
  const busy = submission === "adding";
  const request = useRef<string | null>(null);
  const changed = () => {
    request.current = null;
    setSubmission(null);
  };
  const invalid = alias && !/^[\p{L}\p{N}][\p{L}\p{N} '\-]*$/u.test(alias);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !onAdd || existing || invalid || !provider) return;
    setSubmission("adding");
    request.current ??= uid("seat");
    try {
      await onAdd(provider.key, { role, alias, request_id: request.current });
      setSubmission(null);
    } catch (e) {
      setSubmission(e instanceof Error ? e : new Error("Check your connection and try again."));
    }
  };
  return (
    <form className="add-agent member-create" data-shared-add data-add-agent data-add-place={place} onChange={changed} onSubmit={submit}>
      <div className="member-intro">
        <MemberPortrait name={existing?.name ?? (alias || provider?.name || "Agent")} named={!!alias} />
        <label>
          <span>Name your agent</span>
          <input ref={input} type="text" name="name" maxLength={40} autoComplete="off" placeholder={provider?.name}
            value={name} onChange={e => setName(e.target.value)} data-add-alias disabled={busy}
            aria-invalid={!!invalid} style={{ fontSize: name.length > 22 ? "var(--text-16)" : name.length > 13 ? "var(--text-20)" : undefined }} />
        </label>
        {!existing && <p>{place === GRID_PLACE ? "Whole Grid" : placeName} · Visible to Grid members</p>}
        {invalid && <p role="alert">Start with a letter or number. Spaces, hyphens and apostrophes are welcome.</p>}
      </div>
      {existing ? <div className="member-found">
        <div role="status">
          <strong>{existing.name} is already on the Council</strong>
          <p>{ROLES[existing.role].label} · {existing.home ?? "Section unavailable"}</p>
        </div>
        {existing.home && <button type="button" className="f-pill is-accent"
          onClick={() => onPick(existing.place, existing.id)}>View {existing.name}</button>}
        <button type="button" className="setup-link" onClick={() => { changed(); setName(""); input.current?.focus(); }}>Choose another name</button>
      </div> : <>
        <fieldset className="member-choices member-providers" disabled={busy}>
          <legend>Provider</legend>
          {providers.map(p => <label key={p.key} data-add-provider={p.key}>
            <input type="radio" name="provider" value={p.key} checked={provider?.key === p.key} onChange={() => choose(p.key)} />
            <span aria-hidden><ProviderMark provider={providerOf(p)} size={26} /></span>{p.name}
          </label>)}
        </fieldset>
        <MemberRoles value={role} change={setRole} busy={busy} />
        <p className="add-note">Shared Huddles run on the inviter’s computer. Choosing a provider here won’t connect an account.</p>
        {submission instanceof Error && <GuideCard guide={{ tone: "error", title: "Couldn’t add this member", body: submission.message }} onDismiss={() => setSubmission(null)} />}
        <button type="submit" className="f-pill is-accent" disabled={busy || !!invalid} data-add-submit>
          {busy ? "Adding…" : "Add to council"}
        </button>
      </>}
    </form>
  );
}

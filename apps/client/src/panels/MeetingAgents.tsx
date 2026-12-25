import { useEffect, useRef, useState } from "react";
import { GRID_PLACE, meetingHelpers, type MeetingSeat, type MeetingVoice, type Mood } from "@foundation/protocol";
import { Avatar, emptyBelow } from "../characters/Avatar";
import { CouncilSilhouette } from "../characters/Council";
import { meetingSeats, useRoster, type RosterCharacter } from "../characters/roster";
import { playVoice } from "../lib/meetingAudio";
import { api } from "../lib/api";
import { PROVIDER_NAME, ProviderMark, providerOf } from "../characters/providers";
import { refreshAvailable } from "../lib/agentsAvailable";
import { openCouncil, selectSeat } from "../lib/councilOpen";
import { selectSharedMember } from "../lib/openSharedMember";
import { useCouncilNotice } from "../lib/posted";
import type { HuddleRoom } from "../lib/huddle";
import { useActiveBoard } from "../shell/Presence";
import { getState, usePanel } from "../state/store";
import { toast } from "../state/ui";
import { activeBoard } from "../sync/board";
import { meetingCouncil, meetingMember, workSection } from "./meetingCouncil";
import { useMeetingCouncil } from "./useMeetingCouncil";
import { useSpareFaces } from "./useSpareFaces";
import "./meeting.css";

type Options = { kokoro: boolean; elevenlabs: boolean };
export function useVoiceChoice(open: boolean) {
  const [options, setOptions] = useState<Options | null>(null);
  const [voice, choose] = useState<MeetingVoice>("text");
  const [confirmed, confirm] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setOptions(null);
    confirm(false);
    void api<Options>("/api/meeting-voice").catch(() => ({ kokoro: false, elevenlabs: false })).then((o) => {
      if (!active) return;
      setOptions(o);
      choose(o.kokoro ? "kokoro" : "text");
    });
    return () => { active = false; };
  }, [open]);
  return { options, voice, choose, confirmed, confirm };
}

export function VoiceChoice({ choice }: { choice?: ReturnType<typeof useVoiceChoice> }) {
  const [sample, setSample] = useState("");
  const [error, setError] = useState(false);
  const stop = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stop.current?.(), []);
  const { options, voice, choose, confirmed, confirm } = choice ?? {
    options: { kokoro: true, elevenlabs: true }, voice: "kokoro", confirmed: false,
    choose: () => {}, confirm: () => {},
  };
  function preview(name: string) {
    stop.current?.();
    setError(false);
    if (sample === name) return setSample("");
    setSample(name);
    stop.current = playVoice("preview", (failed) => { setSample(""); setError(failed); }, name);
  }
  return <div className="meeting-agents">
    <label className="huddle-pop-row">AI voice
      <select className="meeting-topics" value={voice} disabled={!options || !choice} onChange={(e) => {
        stop.current?.();
        setSample("");
        setError(false);
        confirm(false);
        choose(e.target.value as MeetingVoice);
      }}>
        <option value="kokoro" disabled={!options?.kokoro}>Kokoro · local</option>
        <option value="elevenlabs" disabled={!options?.elevenlabs}>ElevenLabs · API</option>
        <option value="text">{options ? "Text only" : "Checking voices…"}</option>
      </select>
    </label>
    {voice === "kokoro" && <div className="huddle-pop-choices">
      {["Piper", "Sage"].map((name) => <button key={name} type="button" disabled={!choice} className="f-pill" onClick={() => preview(name)}>
        {sample === name ? "Stop" : "Preview"} {name}
      </button>)}
    </div>}
    {error && <span className="huddle-pop-note" role="status">Couldn’t play this voice.</span>}
    {options && !options.kokoro && !options.elevenlabs && <p className="huddle-pop-note">Install Kokoro or configure ElevenLabs on the host for spoken replies.</p>}
    {voice === "elevenlabs" && <label className="huddle-pop-check">
      <input type="checkbox" checked={confirmed} onChange={(e) => confirm(e.target.checked)} />
      Send this agent’s replies to ElevenLabs for speech. Each reply uses paid credits.
    </label>}
  </div>;
}

/** Design specimen uses the same paired seats as a room with both helpers. */
export function HelperFace({ name, talking }: { name: string; talking: boolean }) {
  const chars = meetingSeats(useRoster(), Object.keys(meetingHelpers));
  return <MeetingAvatar name={name} character={chars[name]} mood={talking ? "talking" : "idle"} still={!talking} />;
}

/** The roster owns the face. Until it can take over, the agent is its own silhouette, in the same place on the bottom edge. */
export function MeetingAvatar({ name, character, mood, still, voiceLevel }: {
  name: string; character?: RosterCharacter; mood: Mood; still?: boolean; voiceLevel?: () => number;
}) {
  const face = character?.meetingRig && !still
    ? { ...character, files: { ...character.files, mavatar: character.meetingRig } } : character;
  const spare = useSpareFaces([name], !character)[name];
  return <span className="meeting-avatar" data-meeting-avatar={name} data-mood={mood} aria-hidden="true"
    onLoadCapture={e => { if (e.target instanceof HTMLImageElement) e.target.style.setProperty("--below", String(emptyBelow(e.target))); }}>
    {face && <Avatar key={face.id} character={face} mood={mood} framing="bust" still={still} voiceLevel={voiceLevel} />}
    <CouncilSilhouette character={character ?? spare} />
  </span>;
}

export type MeetingInvite = Pick<MeetingSeat, "helper" | "council" | "gridWork">;
type Invite = (name: string, options: MeetingInvite) => void;
type Room = Pick<HuddleRoom, "board" | "huddleId">;

type Group = "Helpers" | "Council" | "Transcript";

export function MeetingAgents({ room, seats, invite, close, children }: {
  room?: Room; seats: MeetingSeat[]; invite?: Invite; close?: () => void; children?: React.ReactNode;
}) {
  const board = useActiveBoard();
  const panel = usePanel(room?.huddleId);
  const section = room ? workSection(room.board, board, panel) : "sample";
  const [group, choose] = useState<Group>("Helpers");
  if (seats.length >= 3) return null;
  const selected = !section && group === "Council" ? "Helpers" : group;
  const free = (name: string) => !seats.some((s) => s.name.toLowerCase() === name.toLowerCase());
  const helpers = (Object.keys(meetingHelpers) as (keyof typeof meetingHelpers)[]).filter(free);
  return <div className="meeting-agents meeting-picker">
    <div className="meeting-groups" role="group" aria-label="Agent types">
      {(["Helpers", "Council", "Transcript"] as const).map((g) => (g !== "Council" || section) &&
        <button key={g} type="button" aria-pressed={selected === g} onClick={() => choose(g)}>{g}</button>)}
    </div>
    {selected === "Helpers" && <>
      {section && free("Sage") && <div className="meeting-picker-work">
        <button type="button" className="f-pill is-agent" disabled={!invite}
          onClick={() => invite?.("Sage", { helper: "Sage", gridWork: true })}>Sage · Grid</button>
        <p className="huddle-pop-note">Try “Sage, add a note saying the test passed.” Only your direct requests can edit this Grid. Some use model credits.</p>
      </div>}
      {section && !free("Sage") && <p className="huddle-pop-note">Let go of Sage to switch between Grid and Decisions.</p>}
      {!section && <p className="huddle-pop-note">Grid work is available in open meetings on a Grid you can edit.</p>}
      {helpers.length > 0 && <>
        <p className="huddle-pop-note">Local helpers flag decisions and follow-ups as you speak.</p>
        <div className="huddle-pop-choices">
          {helpers.map((name) => <button key={name} type="button" className="f-pill" disabled={!invite}
            onClick={() => invite?.(name, { helper: name })}>{name} · {meetingHelpers[name].role}</button>)}
        </div>
      </>}
    </>}
    {selected === "Council" && section && (room
      ? <MeetingCouncil room={room} section={section} present={seats} invite={invite} close={close} />
      : <CouncilRows rows={exampleSeats} />)}
    {selected === "Transcript" && (children ?? <p className="huddle-pop-note">Model agents answer from recent conversation without access to the Grid.</p>)}
  </div>;
}

type Rows = ReturnType<typeof meetingCouncil>;
const sample = { key: "claude", name: "Claude", provider: "claude", where: "cloud", tools: true, service: "Claude", by: "", byName: "", at: 0 } as const;
const exampleSeats = meetingCouncil("sample", {
  sample: [{ ...sample, alias: "Wren" }],
  [GRID_PLACE]: [{ ...sample, alias: "Rowan", key: "api:openai", provider: "chatgpt" }],
}, { loaded: true, agents: [{ key: "claude", ready: true }, { key: "api:openai", ready: true }] }, []);

export function LocalCouncilSample() {
  return <CouncilRows rows={exampleSeats} local="Qwen 2.5 · local" />;
}

export function MeetingCouncil({ room, section, present, invite, close, local, prepare }: {
  room: Room; section: string; present: MeetingSeat[]; invite?: Invite; close?: () => void; local?: string | null;
  prepare?: () => Promise<boolean>;
}) {
  const rows = useMeetingCouncil(section, present);
  const notice = useCouncilNotice();
  useEffect(() => { void refreshAvailable(); }, []);
  function show(place: string, id?: string) {
    close?.();
    if (local !== undefined && id) return selectSharedMember(place, id);
    openCouncil(place === GRID_PLACE ? { kind: "board" } : { kind: "section", id: place });
    if (id) selectSeat(place + ":" + id, true);
  }
  async function ask({ name, seatId, place }: Rows[number]) {
    if (prepare && !await prepare()) return;
    const board = activeBoard();
    if (!board || workSection(room.board, board, getState().panels[room.huddleId]) !== section)
      return toast("Return to this meeting’s Grid to invite an agent.");
    if (!meetingMember(board.doc, section, { place, seatId }, name, local !== undefined))
      return toast("That Council seat changed. Choose it again.");
    invite?.(name, { gridWork: true, council: { place, seatId } });
  }
  if (!rows.length && notice) return <p className="huddle-pop-note" role="status">{notice}</p>;
  if (!rows.length) return <>
    <p className="huddle-pop-note">No Council members are available for this Huddle.</p>
    <button type="button" className="f-pill" onClick={() => show(section)}>Open section Council</button>
  </>;
  return <CouncilRows rows={rows} ask={invite && ask} show={show} local={local} />;
}

function CouncilRows({ rows, ask, show, local }: { rows: Rows; local?: string | null; ask?: (row: Rows[number]) => void; show?: (place: string, id: string) => void }) {
  const faces = meetingSeats(useRoster(), rows.map((row) => row.name));
  return <>
    <p className="huddle-pop-note">{local !== undefined ?
      "Say a name to ask about a note, table or checklist. With just the two of you, simply talk. The local model uses recent discussion and excerpts from this section. Only you can ask it to add a card." :
      "Start with the agent’s name. Only your requests can edit this section or Grid. Its configured model may use credits."}</p>
    {rows.map((row) => {
      const { name, agent, place, placeName, seatId, status } = row;
      const provider = providerOf(agent);
      const face = faces[name];
      const offline = local === null || local === "";
      const model = local === undefined ? PROVIDER_NAME[provider] : local || "Local model";
      return <div key={JSON.stringify([place, seatId])} className="meeting-agent-choice">
        <div className="meeting-agent-portrait" aria-hidden="true">
          {face ? <Avatar character={face} mood="idle" framing="bust" still /> : <ProviderMark provider={provider} />}
        </div>
        <div>
          <strong>{name}</strong>
          <p className="huddle-pop-note">{placeName} · {model} · {
            status === "Ready" && offline ? local === null ? "Offline" : "Checking…" : status
          }</p>
        </div>
        {status === "Council only" ? <button type="button" className="huddle-link" aria-label={"Open " + name + " in Council"}
          disabled={!show} onClick={() => show?.(place, seatId)}>Open Council</button> :
          status === "Ready" && <button type="button" className="f-pill is-agent" aria-label={"Invite " + name}
            disabled={!ask} onClick={() => ask?.(row)}>Invite</button>}
      </div>;
    })}
  </>;
}

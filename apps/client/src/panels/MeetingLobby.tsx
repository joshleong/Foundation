import { useActiveBoard } from "../shell/Presence";
import { meetingSeats, starterCharacters, useRoster, type RosterCharacter } from "../characters/roster";
import { CouncilSilhouette } from "../characters/Council";
import { GRID_PLACE, ROLES } from "@foundation/protocol";
import { useCrew } from "../lib/crewWatch";
import { useJoinedRoom, useLiveAgents } from "../lib/huddle";
import { useMeetingCouncil } from "./useMeetingCouncil";
import { agentActivity } from "./meetingActivity";
import { usePanel } from "../state/store";
import { workSection } from "./meetingCouncil";
import { useEffect, useId, useRef, useState } from "react";
import { HuddlePeople, useInvite, type TrayInvite } from "../shell/HuddleTray";
import { TogetherSeat } from "./Together";
import { usePaperColor } from "../lib/cardPaper";
import { FLOWFORM } from "../backend/line";
import { inDesktopApp } from "../backend/native";
import { speechHint, TranscriptionControl, useWhisper } from "./MeetingTranscription";
import type { DeviceChoiceOnJoin, HuddleRoom, RoomView } from "../lib/huddle";
import { MeetingDock } from "./MeetingStack";
import { IconClose, IconDownload, IconLock, IconSearch } from "../chat/Icons";
import { DeviceChip } from "./DeviceChip";
import { MeetingGlyph } from "./MeetingGlyph";
import { canRelay } from "../lib/meetingRelay";
import { CamGlyph, CamOffGlyph, MicGlyph, MicOffGlyph } from "./HuddleCall";

export function DesktopDownload() {
  if (FLOWFORM || inDesktopApp()) return null;
  const { platform, maxTouchPoints } = navigator;
  if (!/^Win/.test(platform) && !(/^Mac/.test(platform) && maxTouchPoints < 2)) return null;
  return <a className="meeting-download" href="https://github.com/joshleong/Foundation/releases/latest" target="_blank" rel="noopener noreferrer"
    aria-label="Get the desktop app" data-tip="Get the desktop app · Windows and Apple silicon Macs · Opens in a new tab">
    <IconDownload /><span>Get the desktop app</span>
  </a>;
}

// Querying the browser's permission state never opens a device or prompts the user.
// WebKit and some desktop hosts defer the answer until a person presses Join.
function useAccess(device: "camera" | "microphone", sample: boolean) {
  const [access, set] = useState<PermissionState>();
  useEffect(() => {
    if (sample || !navigator.permissions?.query) return;
    let cancelled = false, status: PermissionStatus | undefined;
    const update = () => set(status?.state);
    void navigator.permissions.query({ name: device as PermissionName }).then(s => {
      if (cancelled) return;
      status = s;
      s.addEventListener("change", update);
      update();
    }).catch(() => {});
    return () => { cancelled = true; status?.removeEventListener("change", update); };
  }, [device, sample]);
  return sample ? "granted" : access;
}

type Place = { board: string; portal: string };
export type QuickAgent = { name: string; council?: { place: string; seatId: string } };
type Agent = QuickAgent & { detail: string; face?: RosterCharacter; active?: boolean; action?: string; home?: string };
const helpers: Agent[] = ["Sage", "Piper"].map(name => ({ name, detail: "Meeting helper" }));

function Suggestions({ board, portal, start, liveOnly, me }: Place & { start?: (agent: QuickAgent) => void; liveOnly?: boolean; me: string }) {
  const invite = useInvite(board, portal, []);
  const active = useActiveBoard();
  const section = workSection(board, active, usePanel(portal));
  const crew = useCrew();
  const joined = useJoinedRoom();
  const shared = workSection(board, active, usePanel(joined?.huddleId));
  const live = useLiveAgents(shared && joined?.board === board ? joined : null);
  const roster = useRoster();
  const rows = useMeetingCouncil(start ? section : undefined, []);
  const council = rows.filter(r => r.status === "Ready").map(r => {
    const home = r.place === section ? "Section Council" : r.place === GRID_PLACE ? "Grid Council" : r.placeName;
    const role = ROLES[r.agent.role ?? "builder"].label;
    const activity = agentActivity(r.agent, active?.status === "live" ? crew : [], live);
    return { council: { place: r.place, seatId: r.seatId }, name: r.name, home, detail: role + " · " + home, ...activity };
  });
  const choices = start && section ? [...council, ...helpers] : [];
  const faces = meetingSeats(roster, choices.map(h => h.name));
  const agents = choices.map(h => ({ ...h, face: faces[h.name] }));
  return <InviteLine me={me} invite={invite && typeof invite !== "string" ? invite : undefined} agents={agents} start={start} local={liveOnly} />;
}

/**
 * You, then the people and agents who could join, standing together (panels/Together.tsx); a press on one invites
 * them. Six stand at first; Show all brings the rest onto more lines, with a field to find one by name.
 */
function InviteLine({ me, invite, agents, start, local }: { me: string; invite?: TrayInvite; agents: Agent[]; start?: (agent: QuickAgent) => void; local?: boolean }) {
  const effect = local ? "Starts the local model on this computer. Your requests can add cards here." :
    "Requests can edit this Grid and use configured model credits.";
  const [expanded, expand] = useState(false);
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const term = query.trim().toLocaleLowerCase();
  const matches = ({ name }: { name: string }) => name.toLocaleLowerCase().includes(term);
  const people = invite?.rows ?? [];
  const total = people.length + agents.length;
  const preview = Math.min(people.length, Math.max(3, 6 - agents.length));
  const visiblePeople = term ? people.filter(matches) : expanded ? people : people.slice(0, preview);
  const visibleAgents = term ? agents.filter(matches) : expanded ? agents : agents.slice(0, 6 - preview);
  const count = visiblePeople.length + visibleAgents.length;
  const [fallback, setFallback] = useState<RosterCharacter[]>([]);
  const needsFaces = agents.some(a => !a.face);
  useEffect(() => {
    if (needsFaces) void starterCharacters().then(setFallback, () => {});
  }, [needsFaces]);
  const spares = meetingSeats({ characters: fallback, avatars: {}, loaded: true }, agents.map(a => a.name));
  return <div className="meeting-suggestions">
    <HuddlePeople me={me} label="Suggested people" more={visibleAgents.length} wrap={expanded && !term}
      invite={invite ? { ...invite, rows: visiblePeople } : null}>
      {visibleAgents.map(({ council, name, detail, face, active, action, home }) =>
        <TogetherSeat agent name={name} key={JSON.stringify([council?.place, council?.seatId, name])}
          figure={<CouncilSilhouette character={face ?? spares[name]} />}
          press={{
            label: "Start muted to invite " + name,
            tip: "Add " + name + " · " + (home || detail) + " · Join with mic and camera off" + (council ? " · " + effect : ""),
            description: [detail, action].filter(Boolean).join(" · "),
            onPress: () => start?.({ name, council }),
            data: { "data-meeting-suggestion": name, "data-active": active ? "" : undefined },
          }} />)}
    </HuddlePeople>
    {total > 6 && <div className="meeting-suggestions-foot">
      {(expanded || term) && <div className="meeting-invite-search">
        <IconSearch />
        <input ref={search} type="text" aria-label="Find a suggestion" placeholder="Find by name"
          value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Escape" && query) { e.stopPropagation(); setQuery(""); }
          }} />
        {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(""); search.current?.focus(); }}><IconClose /></button>}
      </div>}
      {term && !count && <p role="status" className="meeting-no-match">No matching suggestions</p>}
      {!term && <button type="button" className="huddle-link" aria-expanded={expanded}
        onClick={() => expand(!expanded)}>{expanded ? "Show fewer" : "Show all " + total}</button>}
    </div>}
  </div>;
}

export function MeetingLobby({ previous, council, start, place, invite, name, me, sample, privateRoom, invitation, liveOnly, capture }: {
  capture?: { media: boolean; change: (on: boolean) => void };
  liveOnly?: boolean;
  start?: (agent: QuickAgent) => void;
  previous?: () => void;
  council?: () => void;
  place?: Place;
  invite?: TrayInvite;
  name: string;
  me: string;
  sample?: boolean;
  privateRoom?: boolean;
  invitation?: React.ReactNode;
}) {
  const paper = usePaperColor(true);
  return <div className="meeting-lobby wheel-own" data-card-paper={paper}>
    <div className="meeting-intro">
      <strong className="meeting-title">{name}</strong>
      {invitation}
    </div>
    {privateRoom || (!invite && !place) ? <InviteLine me={me} agents={[]} /> :
      invite ? <InviteLine me={me} invite={invite} agents={[{ name: "Wren", detail: "Working on this Grid", active: true, action: "Reading the Grid" }, ...helpers]} /> :
      place && <Suggestions {...place} me={me} start={start} liveOnly={liveOnly} />}
    <div className="meeting-quick" role="group" aria-label="Huddle options">
      {council && <button type="button" className="huddle-link is-agent" onClick={council}
        data-tip={liveOnly ? "Start with mic and camera off, then choose agents" : "Set up an agent review"}>
        {liveOnly ? "Start with agents" : "Set up review"}</button>}
      {previous && <button type="button" className="huddle-link" onClick={previous}>Previous huddles</button>}
      {capture && <label className="meeting-record-choice" data-tip="Section changes, your notes and agent replies stay on this device. Include your own camera, mic and shared screen too.">
        <input type="checkbox" checked={capture.media} onChange={e => capture.change(e.target.checked)} />
        Record my media locally
      </label>}
      {!sample && <DesktopDownload />}
    </div>
  </div>;
}

type Setup = {
  devices: DeviceChoiceOnJoin;
  change: (v: DeviceChoiceOnJoin) => void;
  liveOnly?: boolean;
  privateRoom?: boolean;
  access?: () => void;
  sample?: boolean;
};

export function JoinControls({ devices, change, liveOnly, privateRoom, access, sample = false }: Setup) {
  const camera = useAccess("camera", sample);
  const mic = useAccess("microphone", sample);
  const permission = (state: PermissionState | undefined, enabled: boolean) =>
    !enabled ? "Off" : state === "denied" ? "Blocked" : state === "prompt" ? "Ask on join" :
      state === "granted" ? "Allowed" : "Check on join";
  const whisper = useWhisper(liveOnly, sample);
  useEffect(() => {
    if (!sample && whisper && !devices.transcription && navigator.language.toLowerCase().startsWith("en"))
      change({ ...devices, transcription: "whisper" });
  }, [whisper, devices, change, sample]);
  const mode = devices.transcription ?? (liveOnly ? "off" : "browser");
  const speech = speechHint(mode, !devices.mic, liveOnly);
  const modeName = mode === "off" ? "Off" : mode === "whisper" ? "Whisper" : "Browser";

  const visibility = privateRoom ? "Invite only" : "Grid access";
  const blocked = (devices.cam && camera === "denied") || (devices.mic && mic === "denied");
  const [open, setOpen] = useState(false);
  const panel = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (!group.current?.contains(event.target as Node)) setOpen(false);
    };
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", close, true);
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("focusin", away, true);
    return () => {
      window.removeEventListener("keydown", close, true);
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("focusin", away, true);
    };
  }, [open]);

  return <div className="meeting-devices" role="group" aria-label="Devices when joining">
    <div className="huddle-ctl-anchor" ref={group}>
      <button type="button" className="huddle-ctl meeting-access" aria-label={visibility}
        ref={trigger} aria-expanded={open} aria-controls={open ? panel : undefined}
        data-tip={visibility + " · Huddle permissions"} onClick={() => setOpen(!open)}>
        {privateRoom ? <IconLock size={16} /> : <MeetingGlyph name="access" />}
        <span>{visibility}</span>
      </button>
      {open && <div className="meeting-actions-sheet meeting-permissions wheel-own" role="group" aria-label="Huddle permissions" id={panel}>
        <div className="meeting-info">
          <strong>{visibility}</strong>
          <span>{privateRoom ? "Only invited people can join." : liveOnly ? "Grid members can watch. Editors can join. To share notes, save them before leaving." : "Anyone on this Grid can watch and join."}</span>
        </div>
        <div className="meeting-permission-list">
          <span>Microphone</span><b>{permission(mic, devices.mic)}</b>
          <span>Camera</span><b>{permission(camera, devices.cam)}</b>
          <span>Transcription</span><b>{modeName}</b>
        </div>
        <p>{blocked ? "Allow blocked devices in site or system settings, or turn them off to join." : "Your camera and microphone stay off until you join."} {speech}</p>
        {access && <button type="button" onClick={access}>
          <MeetingGlyph name="calendar" />{liveOnly ? "Share and schedule" : "Meeting settings"}<MeetingGlyph name="next" />
        </button>}
      </div>}
    </div>
    <button type="button" className={"huddle-ctl" + (!devices.mic || mic === "denied" ? " is-off" : "")}
      aria-label={!devices.mic ? "Mic off" : mic === "denied" ? "Mic blocked" : "Mic on"} aria-pressed={devices.mic}
      data-tip={"Microphone · " + permission(mic, devices.mic)}
      onClick={() => change({ ...devices, mic: !devices.mic })}>
      {devices.mic ? <MicGlyph /> : <MicOffGlyph />}
      {devices.mic && mic === "denied" && <span className="meeting-blocked" role="status" aria-label="Microphone blocked">!</span>}
    </button>
    <button type="button" className={"huddle-ctl" + (!devices.cam || camera === "denied" ? " is-off" : "")}
      aria-label={!devices.cam ? "Camera off" : camera === "denied" ? "Camera blocked" : "Camera on"} aria-pressed={devices.cam}
      data-tip={"Camera · " + permission(camera, devices.cam)}
      onClick={() => change({ ...devices, cam: !devices.cam })}>
      {devices.cam ? <CamGlyph /> : <CamOffGlyph />}
      {devices.cam && camera === "denied" && <span className="meeting-blocked" role="status" aria-label="Camera blocked">!</span>}
    </button>
    <TranscriptionControl mode={mode} muted={!devices.mic} whisper={whisper} liveOnly={liveOnly}
      change={transcription => change({ ...devices, transcription })} />
    <DeviceChip sample={sample} />
  </div>;
}

export function LobbySpecimen() {
  const [media, setMedia] = useState(false);
  const [devices, change] = useState<DeviceChoiceOnJoin>({ mic: false, cam: true });
  const [invited, setInvited] = useState(new Set(["1"]));
  const name = "Airform design review";
  return <div className="meeting-stack-sample meeting-example-lobby">
    <div className="huddle-body meeting-room meeting-stack">
      <MeetingLobby name={name} me="Ada Lovelace" sample capture={{ media, change: setMedia }}
        previous={() => {}} council={() => {}} liveOnly invite={{
          rows: ["Kai Moreno", "Ivo Sato", "Lea Okafor"].map((name, i) =>
            ({ id: String(i), name, kind: "person", detail: ["pinged 5m ago", "made this", "On this Grid"][i],
              active: i === 2, zone: i === 2 ? "UTC+2" : undefined })),
          invited, onInvite: r => setInvited(new Set(invited).add(r.id)),
        }} />
      <MeetingDock name={name} page="room" open={() => {}} canEdit said={0} liveOnly
        status={<span className="huddle-status"><span className="f-dot" />Quiet</span>}>
        <JoinControls devices={devices} change={change} liveOnly sample />
        <button className="f-pill is-accent" disabled>Start the huddle</button>
      </MeetingDock>
    </div>
  </div>;
}

export function MeetingConnection({ room, view }: { room: HuddleRoom; view: RoomView }) {
  const participants = view.peers.filter((p) => p.sending);
  const waiting = participants.some((p) => p.state !== "connected" && (!p.muted || !p.camOff));
  const requested = participants.some((p) => p.relay);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) { setSlow(false); return; }
    const timer = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(timer);
  }, [waiting]);
  if (view.status !== "live") return <div className="meeting-connection" role="status">{view.error ?? "Connecting to the room…"}</div>;
  if (!slow && !view.relay && !requested && !view.relayError) return null;
  if (room.meta.liveOnly) return <div className="meeting-connection" role="status">Connecting directly to other devices. If video stalls, try a different network.</div>;
  const supported = canRelay();
  const message = view.relay ? (participants.some((p) => p.relayed) ? "Camera and mic via Foundation · Screen sharing stays direct" : requested ? "Relay on · Waiting for media" : "Waiting for others to enable the relay.")
    : !supported ? "Relay unavailable in this browser. Trying a direct connection."
    : "Route camera and mic through Foundation with others who opt in.";
  return (
    <div className="meeting-connection" role="status">
      <span>{view.relayError || message}</span>
      {supported && <button className="f-pill" onClick={() => room.setRelay(!view.relay)}>{view.relay ? "Use direct" : "Use relay"}</button>}
    </div>
  );
}

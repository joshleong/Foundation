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
import { InviteButtons, useInvite, type TrayInvite } from "../shell/HuddleTray";
import { FLOWFORM } from "../backend/line";
import { inDesktopApp } from "../backend/native";
import { speechHint, TranscriptionControl, useWhisper } from "./MeetingTranscription";
import type { DeviceChoiceOnJoin, HuddleRoom, RoomView } from "../lib/huddle";
import { MeetingDock } from "./MeetingStack";
import { IconLock, IconPlus } from "../chat/Icons";
import { DeviceChip } from "./DeviceChip";
import { MeetingGlyph } from "./MeetingGlyph";
import { canRelay } from "../lib/meetingRelay";
import { CamGlyph, CamOffGlyph, MicGlyph, MicOffGlyph, Portrait } from "./HuddleCall";

export function DesktopDownload() {
  if (FLOWFORM || inDesktopApp()) return null;
  const { platform, maxTouchPoints } = navigator;
  if (!/^Win/.test(platform) && !(/^Mac/.test(platform) && maxTouchPoints < 2)) return null;
  return <a className="meeting-download" href="https://github.com/joshleong/Foundation/releases/latest" target="_blank" rel="noopener noreferrer"
    data-tip="Foundation for Windows and Apple silicon Macs · Opens in a new tab">Get the desktop app</a>;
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

function Suggestions({ board, portal, start, liveOnly }: Place & { start?: (agent: QuickAgent) => void; liveOnly?: boolean }) {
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
  return <InviteGrid invite={invite && typeof invite !== "string" ? invite : undefined} agents={agents} start={start} local={liveOnly} />;
}

function InviteGrid({ invite, agents, start, local }: { invite?: TrayInvite; agents: Agent[]; start?: (agent: QuickAgent) => void; local?: boolean }) {
  const effect = local ? "Starts the local model on this computer. Your requests can add cards here." :
    "Requests can edit this Grid and use configured model credits.";
  const [expanded, expand] = useState(false);
  const people = invite?.rows ?? [];
  const total = people.length + agents.length;
  const count = expanded ? people.length : Math.min(people.length, Math.max(3, 6 - agents.length));
  const visibleAgents = expanded ? agents : agents.slice(0, 6 - count);
  const [fallback, setFallback] = useState<RosterCharacter[]>([]);
  const needsFaces = agents.some(a => !a.face);
  useEffect(() => {
    if (needsFaces) void starterCharacters().then(setFallback, () => {});
  }, [needsFaces]);
  const spares = meetingSeats({ characters: fallback, avatars: {}, loaded: true }, agents.map(a => a.name));
  if (!total) return null;
  return <div className="meeting-suggestions">
    <div className="meeting-suggestions-title">
      <span>{agents.length ? people.length ? "People and agents" : "Agents" : "Invite via ChatForm"}</span>
      {total > 6 && <button type="button" className="huddle-link" aria-expanded={expanded}
        onClick={() => expand(!expanded)}>{expanded ? "Show fewer" : "Show all " + total}</button>}
    </div>
    <div className="meeting-people" aria-label="Suggested people" role="group">
      {invite && <InviteButtons invite={{ ...invite, rows: people.slice(0, count) }} seats />}
      {visibleAgents.map(({ council, name, detail, face, active, action, home }) =>
        <button className="meeting-seat is-agent" type="button" key={JSON.stringify([council?.place, council?.seatId, name])} data-meeting-suggestion={name}
          aria-label={"Start muted to invite " + name}
          data-active={active || undefined} aria-description={[detail, action].filter(Boolean).join(" · ")}
          data-tip={"Add " + name + " · " + (home || detail) + " · Join with mic and camera off" + (council ? " · " + effect : "")}
          onClick={() => start?.({ name, council })}>
          <span className="meeting-seat-image">
            {action && <span key={action} className="meeting-work-echo" aria-hidden>{action}</span>}
            <span className="meeting-figure"><CouncilSilhouette character={face ?? spares[name]} /></span>
            <span className="huddle-tray-badge" aria-hidden><IconPlus /></span>
          </span>
          <span className="meeting-seat-name">{name}</span>
          <span className="meeting-seat-detail">{detail}</span>
        </button>)}
    </div>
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
  return <div className="meeting-lobby wheel-own">
    <div className="meeting-lobby-content">
      <div className="meeting-identity">
        <Portrait name={me} size={40} />
        <div>
          <strong className="meeting-title">{name}</strong>
          <p>Joining as {me}</p>
          {invitation}
        </div>
      </div>
      {!privateRoom && (invite ? <InviteGrid invite={invite} agents={[{ name: "Wren", detail: "Working on this Grid", active: true, action: "Reading the Grid" }, ...helpers]} /> :
        place && <Suggestions {...place} start={start} liveOnly={liveOnly} />)}
      <div className="meeting-quick" role="group" aria-label="Huddle options">
        {council && <button className="f-pill is-agent" onClick={council} data-tip={liveOnly ?
          "Start with mic and camera off, then choose agents" : "Set up an agent review"}>
          <MeetingGlyph name="review" />{liveOnly ? "Start with agents" : "Set up review"}</button>}
        {previous && <button className="f-pill" onClick={previous}><MeetingGlyph name="clock" />Previous huddles</button>}
        {capture && <label className="meeting-record-choice" data-tip="Section changes, your notes and agent replies stay on this device. Include your own camera, mic and shared screen too.">
          <input type="checkbox" checked={capture.media} onChange={e => capture.change(e.target.checked)} />
          Record my media locally
        </label>}
        {!sample && <DesktopDownload />}
      </div>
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

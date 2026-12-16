import { useActiveBoard } from "../shell/Presence";
import { meetingSeats, useRoster, type RosterCharacter } from "../characters/roster";
import { usePosted } from "../lib/posted";
import { useAvailable } from "../lib/agentsAvailable";
import { useCapabilities } from "../lib/capabilities";
import { usePanel } from "../state/store";
import { MeetingAvatar } from "./MeetingAgents";
import { councilKey, meetingCouncil, workSection } from "./meetingCouncil";
import { useEffect, useId, useRef, useState } from "react";
import { InviteButtons, useInvite, type TrayInvite } from "../shell/HuddleTray";
import { FLOWFORM } from "../backend/line";
import { inDesktopApp } from "../backend/native";
import { api } from "../lib/api";
import { localWhisperAvailable } from "../lib/sharedVoice";
import type { DeviceChoiceOnJoin, HuddleRoom, RoomView } from "../lib/huddle";
import { MeetingDock } from "./MeetingStack";
import { IconLock } from "../chat/Icons";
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
type Agent = { key: string; name: string; detail: string; face?: RosterCharacter };
const helpers = ["Sage", "Piper"].map(name => ({ key: name, name, detail: "Meeting helper" }));

function Suggestions({ board, portal, liveOnly, start }: Place & { liveOnly?: boolean; start?: (key: string) => void }) {
  const invite = useInvite(board, portal, []);
  const section = workSection(board, useActiveBoard(), usePanel(portal));
  const posted = usePosted();
  const available = useAvailable();
  const caps = useCapabilities();
  const roster = useRoster();
  const rows = section && start && (!liveOnly || caps.gridHuddleCouncil)
    ? meetingCouncil(section, posted, available, []) : [];
  const council = rows.filter(r => liveOnly ? r.agent.id && !helpers.some(h => h.name === r.name) : r.status === "Ready")
    .map(r => ({ key: councilKey(r), name: r.name, detail: r.place === section ? "Section Council" : "Grid Council" }));
  const choices = start && section ? [...council, ...helpers] : [];
  const faces = meetingSeats(roster, choices.map(h => h.name));
  const agents = choices.map(h => ({ ...h, face: faces[h.name] }));
  return <InviteGrid invite={invite && typeof invite !== "string" ? invite : undefined} agents={agents} start={start} />;
}

function InviteGrid({ invite, agents, start }: { invite?: TrayInvite; agents: Agent[]; start?: (key: string) => void }) {
  const [expanded, expand] = useState(false);
  const people = invite?.rows ?? [];
  const total = people.length + agents.length;
  if (!total) return null;
  const count = expanded ? people.length : Math.min(people.length, Math.max(3, 6 - agents.length));
  const visibleAgents = expanded ? agents : agents.slice(0, 6 - count);
  return <div className="meeting-suggestions">
    <div className="meeting-suggestions-title">
      <span>{agents.length ? people.length ? "People and agents" : "Agents" : "Invite via ChatForm"}</span>
      {total > 6 && <button type="button" className="huddle-link" aria-expanded={expanded}
        onClick={() => expand(!expanded)}>{expanded ? "Show fewer" : "Show all " + total}</button>}
    </div>
    <div className="meeting-people" aria-label="Suggested people" role="group">
      {invite && <InviteButtons invite={{ ...invite, rows: people.slice(0, count) }} seats />}
      {visibleAgents.map(({ key, name, detail, face }) =>
        <button className="meeting-seat is-agent" type="button" key={key} data-meeting-suggestion={name}
          aria-label={"Start muted to invite " + name}
          data-tip={name + " · Start with mic and camera off, then confirm the invitation"}
          onClick={() => start?.(key)}>
          <span className="meeting-seat-image">
            <MeetingAvatar name={name} character={face} mood="idle" silhouette />
            <span className="huddle-tray-badge" aria-hidden><MeetingGlyph name="review" /></span>
          </span>
          <span className="meeting-seat-name">{name}</span>
          <span className="meeting-seat-detail">{detail}</span>
        </button>)}
    </div>
  </div>;
}

export function MeetingLobby({ previous, council, start, place, invite, name, me, sample, privateRoom, invitation, liveOnly }: {
  liveOnly?: boolean;
  start?: (key: string) => void;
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
      {!privateRoom && (invite ? <InviteGrid invite={invite} agents={[{ key: "wren", name: "Wren", detail: "Grid Council" }, ...helpers]} /> :
        place && <Suggestions {...place} start={start} liveOnly={liveOnly} />)}
      <div className="meeting-quick" role="group" aria-label="Huddle options">
        {council && <button className="f-pill is-agent" onClick={council} data-tip={liveOnly ?
          "Start with mic and camera off, then choose agents" : "Set up an agent review"}>
          <MeetingGlyph name="review" />{liveOnly ? "Start with agents" : "Set up review"}</button>}
        {previous && <button className="f-pill" onClick={previous}><MeetingGlyph name="clock" />Previous huddles</button>}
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
  const [whisper, setWhisper] = useState(sample);
  useEffect(() => {
    if (sample) return;
    if (liveOnly) {
      let mounted = true;
      void localWhisperAvailable().then((available) => { if (mounted) setWhisper(available); });
      return () => { mounted = false; };
    }
    void api<{ whisper: boolean }>("/api/meeting-voice").then((v) => setWhisper(v.whisper)).catch(() => {});
  }, [sample, liveOnly]);
  useEffect(() => {
    if (!liveOnly && whisper && !devices.transcription && navigator.language.toLowerCase().startsWith("en"))
      change({ ...devices, transcription: "whisper" });
  }, [whisper, devices, change, liveOnly]);
  const mode = devices.transcription ?? (liveOnly ? "off" : "browser");
  const speech = mode === "off" ? "You can still type notes." : !devices.mic ? "Transcription pauses while muted." :
    mode === "whisper" ? (liveOnly ? "Whisper runs on this computer. Only text goes to notes." : "Whisper runs on the Foundation host.") :
    "Your browser may send speech off-device.";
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
          <span>{privateRoom ? "Only invited people can join." : liveOnly ? "Grid members can watch. Editors can join. Save notes before leaving." : "Anyone on this Grid can watch and join."}</span>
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
    <label className={"huddle-ctl meeting-transcription" + (mode !== "off" ? " is-on" : "")}
      data-tip={"Transcription · " + modeName + " · " + speech}>
      <MeetingGlyph name="transcript" />
      <select aria-label="Transcription" value={mode}
        onChange={e => change({ ...devices, transcription: e.target.value as DeviceChoiceOnJoin["transcription"] })}>
        {(!liveOnly || whisper || mode === "whisper") && <option value="whisper" disabled={!whisper}>{liveOnly ? "Local Whisper · English" : "Whisper · English"}</option>}
        <option value="browser">Browser · may send speech off device</option>
        <option value="off">Off</option>
      </select>
    </label>
    <DeviceChip sample={sample} />
  </div>;
}

export function LobbySpecimen() {
  const [devices, change] = useState<DeviceChoiceOnJoin>({ mic: false, cam: true });
  const [invited, setInvited] = useState(new Set(["1"]));
  const name = "Airform design review";
  return <div className="meeting-stack-sample meeting-example-lobby">
    <div className="huddle-body meeting-room meeting-stack">
      <MeetingLobby name={name} me="Ada Lovelace" sample
        previous={() => {}} council={() => {}} liveOnly invite={{
          rows: ["Kai Moreno", "Ivo Sato", "Lea Okafor"].map((name, i) =>
            ({ id: String(i), name, kind: "person", detail: ["pinged 5m ago", "made this", "here now"][i] })),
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

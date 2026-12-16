import { useEffect, useState } from "react";
import { InviteButtons, useInvite, type TrayInvite } from "../shell/HuddleTray";
import { FLOWFORM } from "../backend/line";
import { inDesktopApp } from "../backend/native";
import { api } from "../lib/api";
import { localWhisperAvailable } from "../lib/sharedVoice";
import type { DeviceChoiceOnJoin, HuddleRoom, RoomView } from "../lib/huddle";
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
function Suggestions({ board, portal }: Place) {
  const invite = useInvite(board, portal, []);
  if (typeof invite === "string" || !invite) return null;
  return <InviteStrip invite={invite} />;
}

function InviteStrip({ invite }: { invite: TrayInvite }) {
  return <div className="meeting-suggestions">
    <div>Invite via ChatForm</div>
    <div className="huddle-tray-people wheel-own" aria-label="Suggested people" role="group">
      <InviteButtons invite={invite} />
    </div>
  </div>;
}

export function MeetingLobby({ previous, council, access, place, invite, name, me, devices, change, compact = false, sample = false, privateRoom = false, invitation, liveOnly = false }: {
  liveOnly?: boolean;
  previous?: () => void;
  council?: () => void;
  access?: () => void;
  place?: Place;
  invite?: TrayInvite;
  name: string; me: string; devices: DeviceChoiceOnJoin; change: (v: DeviceChoiceOnJoin) => void; compact?: boolean; sample?: boolean; privateRoom?: boolean; invitation?: React.ReactNode;
}) {
  const camera = useAccess("camera", sample);
  const mic = useAccess("microphone", sample);
  const permission = (state: PermissionState | undefined, enabled: boolean) =>
    state === "denied" ? "Blocked" : !enabled ? "Off" : state === "prompt" ? "Ask on join" : "On";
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
  const speech = !devices.mic ? "Paused while muted." :
    mode === "whisper" ? (liveOnly ? "English on this computer. Only text goes to notes." : "Runs on the Foundation host.") :
    mode === "off" ? "You can still type notes." : "Your browser may send speech off-device.";

  return (
    <div className={"meeting-lobby wheel-own" + (compact ? " is-compact" : "")}>
      {!compact && <div className="meeting-identity">
        <Portrait name={me} size={48} />
        <div>
          <strong className="meeting-title">{name}</strong>
          <p>Joining as {me}</p>
          {invitation}
        </div>
      </div>}
      {!compact && !privateRoom && (invite ? <InviteStrip invite={invite} /> : place && <Suggestions {...place} />)}
      <div className="meeting-devices" role="group" aria-label="Devices when joining">
        <button className="meeting-option" aria-label={devices.mic ? "Mic on" : "Mic off"}
          aria-pressed={devices.mic} onClick={() => change({ ...devices, mic: !devices.mic })}>
          {devices.mic ? <MicGlyph /> : <MicOffGlyph />}
          <span>Mic <em>{permission(mic, devices.mic)}</em></span>
          <span className="meeting-switch" aria-hidden />
        </button>
        <button className="meeting-option" aria-label={devices.cam ? "Camera on" : "Camera off"}
          aria-pressed={devices.cam} onClick={() => change({ ...devices, cam: !devices.cam })}>
          {devices.cam ? <CamGlyph /> : <CamOffGlyph />}
          <span>Camera <em>{permission(camera, devices.cam)}</em></span>
          <span className="meeting-switch" aria-hidden />
        </button>
      </div>
      {((devices.cam && camera === "denied") || (devices.mic && mic === "denied")) &&
        <p role="status">Allow the blocked device in site or system settings, or turn it off to join.</p>}
      <label className="meeting-option meeting-transcription">
          <MeetingGlyph name="transcript" />
          <span>Transcription<small>{speech}</small></span>
          <select className="meeting-topics" aria-label="Transcription" value={mode}
            onChange={(e) => change({ ...devices, transcription: e.target.value as DeviceChoiceOnJoin["transcription"] })}>
            {(!liveOnly || whisper || mode === "whisper") && <option value="whisper" disabled={!whisper}>{liveOnly ? "Local Whisper · English" : "Whisper · English"}</option>}
            <option value="browser">Browser</option>
            <option value="off">Off</option>
          </select>
      </label>
      {!compact && <div className="meeting-quick" role="group" aria-label="Huddle options">
        {access && <button className="f-pill" onClick={access}><MeetingGlyph name="access" />
          {privateRoom ? "Invite only" : "Grid access"}</button>}
        {council && <button className="f-pill is-agent" onClick={council} data-tip={liveOnly ?
          "Start with mic and camera off, then choose agents" : "Set up an agent review"}>
          <MeetingGlyph name="review" />{liveOnly ? "Start with agents" : "Set up review"}</button>}
        {previous && <button className="f-pill" onClick={previous}><MeetingGlyph name="clock" />Previous huddles</button>}
      </div>}
      <p className="meeting-access">
        <span>{liveOnly ? "Grid members can watch. Editors can join. Save notes before leaving." : privateRoom ? "Only invited people can join." : "Anyone on this grid can watch and join."}{compact && devices.mic && " " + speech}</span>
        {!sample && <DesktopDownload />}
      </p>
    </div>
  );
}

export function LobbySpecimen() {
  const [devices, change] = useState<DeviceChoiceOnJoin>({ mic: false, cam: true });
  const [invited, setInvited] = useState(new Set(["1"]));
  return <div className="meeting-example meeting-example-lobby">
    <MeetingLobby name="Airform design review" me="Ada Lovelace" devices={devices} change={change} sample
      previous={() => {}} council={() => {}} access={() => {}} liveOnly invite={{
        rows: ["Kai Moreno", "Ivo Sato", "Lea Okafor", "Noa Berg"].map((name, i) =>
          ({ id: String(i), name, kind: "person", detail: "here now" })),
        invited, onInvite: r => setInvited(new Set(invited).add(r.id)),
      }} />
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

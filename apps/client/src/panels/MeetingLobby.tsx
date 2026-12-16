import { useEffect, useState } from "react";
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

export function MeetingLobby({ name, me, devices, change, compact = false, sample = false, privateRoom = false, invitation, liveOnly = false }: {
  liveOnly?: boolean;
  name: string; me: string; devices: DeviceChoiceOnJoin; change: (v: DeviceChoiceOnJoin) => void; compact?: boolean; sample?: boolean; privateRoom?: boolean; invitation?: React.ReactNode;
}) {
  const [whisper, setWhisper] = useState(sample);
  useEffect(() => {
    if (liveOnly) {
      let mounted = true;
      void localWhisperAvailable().then((available) => { if (mounted) setWhisper(available); });
      return () => { mounted = false; };
    }
    if (!sample && !liveOnly) void api<{ whisper: boolean }>("/api/meeting-voice").then((v) => setWhisper(v.whisper)).catch(() => {});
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
      <div className="meeting-devices" role="group" aria-label="Devices when joining">
        <button className="meeting-option" aria-label={devices.mic ? "Mic on" : "Mic off"}
          aria-pressed={devices.mic} onClick={() => change({ ...devices, mic: !devices.mic })}>
          {devices.mic ? <MicGlyph /> : <MicOffGlyph />}
          <span>Microphone<small>{devices.mic ? "Join unmuted." : "Join muted."}</small></span>
          <span className="meeting-switch" aria-hidden />
        </button>
        <button className="meeting-option" aria-label={devices.cam ? "Camera on" : "Camera off"}
          aria-pressed={devices.cam} onClick={() => change({ ...devices, cam: !devices.cam })}>
          {devices.cam ? <CamGlyph /> : <CamOffGlyph />}
          <span>Camera<small>{devices.cam ? "Share your video." : "Use your portrait."}</small></span>
          <span className="meeting-switch" aria-hidden />
        </button>
        <label className="meeting-option">
          <MeetingGlyph name="transcript" />
          <span>Transcription<small>{speech}</small></span>
          <select className="meeting-topics" aria-label="Transcription" value={mode}
            onChange={(e) => change({ ...devices, transcription: e.target.value as DeviceChoiceOnJoin["transcription"] })}>
            {(!liveOnly || whisper || mode === "whisper") && <option value="whisper" disabled={!whisper}>{liveOnly ? "Local Whisper · English" : "Whisper · English"}</option>}
            <option value="browser">Browser</option>
            <option value="off">Off</option>
          </select>
        </label>
      </div>
      <p className="meeting-access">
        <span>{liveOnly ? "Grid members can watch. Editors can join. Notes last until the call ends." : privateRoom ? "Only invited people can join." : "Anyone on this grid can watch and join."}{compact && devices.mic && " " + speech}</span>
        <DesktopDownload />
      </p>
    </div>
  );
}

export function LobbySpecimen() {
  const [devices, change] = useState<DeviceChoiceOnJoin>({ mic: false, cam: true });
  return <div className="meeting-example meeting-example-lobby"><MeetingLobby name="Airform design review" me="Ada Lovelace" devices={devices} change={change} sample /></div>;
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

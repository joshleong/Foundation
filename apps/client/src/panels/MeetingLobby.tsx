import { useEffect, useState } from "react";
import type { DeviceChoiceOnJoin, HuddleRoom, RoomView } from "../lib/huddle";
import { canRelay } from "../lib/meetingRelay";
import { CamGlyph, CamOffGlyph, MicGlyph, MicOffGlyph, Portrait } from "./HuddleCall";

export function MeetingLobby({ name, me, devices, change, compact = false }: {
  name: string; me: string; devices: DeviceChoiceOnJoin; change: (v: DeviceChoiceOnJoin) => void; compact?: boolean;
}) {
  return (
    <div className={"meeting-lobby" + (compact ? " is-compact" : "")}>
      {!compact && <>
        <Portrait name={me} size={58} />
        <strong className="meeting-title">{name}</strong>
        <span>Joining as {me}</span>
      </>}
      <div className="meeting-devices" role="group" aria-label="Devices when joining">
        <button className="f-pill" aria-pressed={devices.mic} onClick={() => change({ ...devices, mic: !devices.mic })}>
          {devices.mic ? <MicGlyph /> : <MicOffGlyph />} Mic {devices.mic ? "on" : "off"}
        </button>
        <button className="f-pill" aria-pressed={devices.cam} onClick={() => change({ ...devices, cam: !devices.cam })}>
          {devices.cam ? <CamGlyph /> : <CamOffGlyph />} Camera {devices.cam ? "on" : "off"}
        </button>
      </div>
      <span>Grid members can watch and listen.{devices.mic ? " Your browser may send speech for transcription." : " You’ll join muted."}</span>
    </div>
  );
}

export function LobbySpecimen() {
  const [devices, change] = useState({ mic: false, cam: true });
  return <div className="meeting-example-lobby"><MeetingLobby name="Airform design review" me="Ada" devices={devices} change={change} /></div>;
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

import { useSharedVoice } from "../lib/sharedVoice";
import type { MeetingSeat } from "@foundation/protocol";
import { HelperFace, LocalCouncilSample, MeetingCouncil, type MeetingInvite } from "./MeetingAgents";
import { useEffect, useState } from "react";
import { useActiveBoard } from "../shell/Presence";
import { usePanel } from "../state/store";
import { workSection } from "./meetingCouncil";
import { joinedRoom, type HuddleRoom } from "../lib/huddle";
import { localCouncilName } from "../lib/sharedCouncil";
import { canStartLocalCouncil, ensureLocalCouncil } from "../lib/startMeetingModels";
import { useWhisper } from "./MeetingTranscription";
import { useCapabilities } from "../lib/capabilities";

const helpers = [
  { name: "Sage", task: "Recaps decisions and open questions" },
  { name: "Piper", task: "Tracks commitments and next steps" },
] as const;

export function SharedHelperPicker({ room, seats, invite, sample }: {
  room?: HuddleRoom;
  seats: MeetingSeat[];
  invite?: (name: string, options?: MeetingInvite) => void;
  sample?: boolean;
}) {
  const voice = useSharedVoice(!sample);
  return <div className="meeting-agents meeting-picker shared-helpers">
    {sample && <><strong>Council</strong><LocalCouncilSample /></>}
    {room && <SharedCouncil room={room} seats={seats} invite={invite} />}
    <strong>Meeting helpers</strong>
    <p className="huddle-pop-note">Say a name with transcription on, or ask in Notes. Helpers use this call’s live notes and can’t edit the Grid.</p>
    {helpers.filter(h => !seats.some(s => s.name === h.name)).map(h =>
      <div className="meeting-agent-choice" key={h.name}>
        <div className="meeting-agent-portrait" aria-hidden="true"><HelperFace name={h.name} talking={false} /></div>
        <div><strong>{h.name}</strong><small>{h.task}</small></div>
        <button type="button" aria-label={"Invite " + h.name} className="f-pill" disabled={sample || !invite} onClick={() => invite?.(h.name)}>Invite</button>
      </div>
    )}
    <label>Voice on this device
      <select className="meeting-topics" value={sample ? "kokoro" : voice.current} disabled={sample || voice.checking}
        onChange={event => voice.select(event.target.value as typeof voice.current)}>
        {(sample || voice.kokoro) && <option value="kokoro">Kokoro · local</option>}
        {voice.system && <option value="system">Natural device voice</option>}
        <option value="text">{voice.checking ? "Checking voices…" : "Text only"}</option>
      </select>
    </label>
    {!sample && !voice.checking && !voice.kokoro && !voice.system && <p className="huddle-pop-note">No local voice found. Read replies in Notes.</p>}
  </div>;
}

function SharedCouncil({ room, seats, invite }: {
  room: HuddleRoom; seats: MeetingSeat[]; invite?: (name: string, options?: MeetingInvite) => void;
}) {
  const { gridHuddleCouncil } = useCapabilities();
  const active = useActiveBoard();
  const section = workSection(room.board, active, usePanel(room.huddleId));
  // Empty during the local probe, null when this device cannot reach its companion.
  const [model, setModel] = useState<string | null>("");
  const [failed, setFailed] = useState(false);
  const whisper = useWhisper(true);
  useEffect(() => {
    let here = true;
    if (gridHuddleCouncil && section) void localCouncilName().catch(() => null).then(m => {
      if (here) setModel(m ?? null);
    });
    return () => { here = false; };
  }, [gridHuddleCouncil, section]);
  if (!gridHuddleCouncil || !section) return null;
  const full = seats.filter(s => s.council).length >= 3;
  const prepare = async () => {
    setModel("");
    const ready = await ensureLocalCouncil().catch(() => undefined);
    setFailed(!ready);
    setModel(ready?.model ?? null);
    const view = room.snapshot();
    return !!ready && joinedRoom() === room && view.status === "live" && view.sending &&
      view.agents.filter(s => s.council).length < 3;
  };
  const canStart = model === null && canStartLocalCouncil();
  return <>
    <strong>Council</strong>
    <MeetingCouncil room={room} section={section} present={seats}
      local={model} invite={(model || canStart) && !full ? invite : undefined} prepare={canStart ? prepare : undefined} />
    {!model && <p className="huddle-pop-note" role="status">{model === null ? <>
      {failed ? "Couldn’t reach the local model. Check the Council companion on this computer." :
        canStart ? "Invite starts the registered local model." : "The local model is offline. Use Foundation desktop on this computer."}{" "}
      <button type="button" className="huddle-link" onClick={prepare}>Retry local model</button>
    </> : "Checking the local model…"}</p>}
    {whisper && room.snapshot().transcription === "off" && <p className="huddle-pop-note">
      Agents can only read typed notes.{" "}
      <button type="button" className="huddle-link" onClick={() => room.setTranscription("whisper")}>Use local Whisper</button>
    </p>}
    {full && <p className="huddle-pop-note">Three Council members are here. Let one go to change the group.</p>}
  </>;
}

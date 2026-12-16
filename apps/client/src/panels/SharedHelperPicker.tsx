import { useSharedVoice } from "../lib/sharedVoice";
import type { MeetingSeat } from "@foundation/protocol";
import { HelperFace } from "./MeetingAgents";

const helpers = [
  { name: "Sage", task: "Recaps decisions and open questions" },
  { name: "Piper", task: "Tracks commitments and next steps" },
] as const;

export function SharedHelperPicker({ seats, invite, sample }: {
  seats: MeetingSeat[];
  invite?: (name: string) => void;
  sample?: boolean;
}) {
  const voice = useSharedVoice(!sample);
  return <div className="meeting-agents meeting-picker shared-helpers">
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

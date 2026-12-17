import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { HuddleRoom, RoomView, Transcription } from "../lib/huddle";
import { localWhisperAvailable, watchWhisper } from "../lib/sharedVoice";
import { MeetingGlyph } from "./MeetingGlyph";

export function useWhisper(liveOnly?: boolean, sample = false) {
  const [available, setAvailable] = useState(sample);
  useEffect(() => {
    if (sample) return;
    let here = true;
    const check = liveOnly ? localWhisperAvailable() :
      api<{ whisper: boolean }>("/api/meeting-voice").then(v => v.whisper).catch(() => false);
    void check.then(ready => { if (here) setAvailable(ready); });
    const stop = liveOnly && watchWhisper(setAvailable);
    return () => { here = false; if (stop) stop(); };
  }, [liveOnly, sample]);
  return available;
}

export function speechHint(mode: Transcription, muted: boolean, liveOnly?: boolean) {
  if (mode === "off") return "Agents can only read your typed notes.";
  if (muted) return "Unmute to transcribe your speech.";
  if (mode === "browser") return "Your browser may send speech off device.";
  return liveOnly ? "Whisper runs on this computer. Only text goes to notes." : "Whisper runs on the Foundation host.";
}

export function TranscriptionControl({ mode, muted, whisper, liveOnly, change, speech }: {
  mode: Transcription; muted: boolean; whisper: boolean; liveOnly?: boolean;
  change: (mode: Transcription) => void; speech?: RoomView["speech"];
}) {
  const failed = speech === "blocked" || speech === "unsupported" || speech === "unavailable";
  const name = mode === "whisper" ? "Whisper" : mode === "browser" ? "Browser" : "Off";
  const hint = failed ? "Couldn’t transcribe. Retry or choose another option." : speechHint(mode, muted, liveOnly);
  return <label className={"huddle-ctl meeting-transcription" + (failed ? " is-off" : mode !== "off" ? " is-on" : "")}
    data-tip={"Transcription · " + name + " · " + hint}>
    <MeetingGlyph name="transcript" />
    {failed && <span className="meeting-blocked" aria-hidden>!</span>}
    <select aria-label="Transcription" aria-description={hint} value={mode}
      onChange={e => change(e.target.value === "retry" ? mode : e.target.value as Transcription)}>
      {failed && <option value="retry">Retry {name}</option>}
      {(!liveOnly || whisper || mode === "whisper") && <option value="whisper" disabled={!whisper}>
        {liveOnly ? "Local Whisper · English" : "Whisper · English"}
      </option>}
      <option value="browser">Browser · may send speech off device</option>
      <option value="off">Off</option>
    </select>
  </label>;
}

export function LiveTranscription({ room, view }: { room: HuddleRoom; view: RoomView }) {
  const whisper = useWhisper(room.meta.liveOnly);
  return <TranscriptionControl mode={view.transcription} muted={view.muted} whisper={whisper} liveOnly={room.meta.liveOnly}
    speech={view.speech} change={mode => room.setTranscription(mode)} />;
}

// A Council member reads finished lines. The speaker’s local capture state determines whether speech can reach it.
export function hearingStatus(view: RoomView) {
  if (view.status !== "live") return "Connecting";
  if (view.speech === "disabled") return "Transcription off";
  if (view.muted) return "Unmute to talk";
  if (view.speech === "on") return "Listening";
  if (view.speech === "test") return "Notes only";
  return "Check transcription";
}

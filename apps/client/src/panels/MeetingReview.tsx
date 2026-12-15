import { useRef, useState } from "react";
import { uid } from "@foundation/protocol";
import { api } from "../lib/api";
import { toast } from "../state/ui";
import { MeetingGlyph } from "./MeetingGlyph";
import { HelperFace } from "./MeetingAgents";
import { meetingAddress } from "./MeetingShare";
import "./meetingReview.css";

type Turn = { speaker: "Piper" | "Sage"; text: string };

export function readReview(script: string): { turns: Turn[]; error?: string } {
  const turns: Turn[] = [];
  for (const [index, line] of script.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const match = line.trim().match(/^(piper|sage)\s*:\s*(.+)$/i);
    if (!match) return { turns, error: "Line " + (index + 1) + " needs Piper: or Sage: followed by their words." };
    if (match[2].length > 500) return { turns, error: "Shorten line " + (index + 1) + " to 500 characters or fewer." };
    if (turns.length === 12) return { turns, error: "Use up to 12 lines per review." };
    turns.push({ speaker: match[1].toLowerCase() === "piper" ? "Piper" : "Sage", text: match[2] });
  }
  return { turns };
}

const example = "Sage: We chose the blue finish for the prototype.\nPiper: Let’s test it under daylight before Friday.";

export function MeetingReview({ board, portal, privateRoom, live, started, sample = false }: {
  board: string; portal: string; privateRoom?: boolean; live: boolean; started: (id: string) => void; sample?: boolean;
}) {
  const [script, setScript] = useState(sample ? example : "");
  const [preview, setPreview] = useState(sample);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const request = useRef("");
  const { turns, error } = readReview(script);
  const start = async () => {
    if (sample || live || busy || !preview || !turns.length || error) return;
    setBusy(true);
    setFailed("");
    try {
      // Retry a lost response with the same key until the user changes the script.
      request.current ||= uid("review");
      const { sessionId } = await api<{ sessionId: string }>(meetingAddress(board, portal) + "/review", {
        method: "POST", json: { request_id: request.current, turns, confirm: true },
      });
      started(sessionId);
    } catch (e) {
      setFailed((e as Error).message || "Couldn’t start the review. Try again.");
    } finally { setBusy(false); }
  };
  return <div className="meeting-sheet meeting-review wheel-own">
    <div className="meeting-heading">
      <div className="meeting-review-faces">
        <HelperFace name="Sage" talking={false} />
        <HelperFace name="Piper" talking={false} />
      </div>
      <div>
        <strong className="meeting-title">{preview ? "Review the script" : "Agent review"}</strong>
        <p>{preview ? "Kokoro reads these lines aloud on the Foundation server." : "Piper and Sage read your script. Your mic and camera stay off."}</p>
      </div>
    </div>
    {preview ? (
      <ol className="meeting-review-turns wheel-own" aria-label="Review script preview" tabIndex={0}>
        {turns.map(({ speaker, text }, i) => <li key={i}><b>{speaker}</b><span>{text}</span></li>)}
      </ol>
    ) : (
      <label>
        <span className="meeting-preview-label"><strong>Review script</strong><span>{turns.length} / 12 lines</span></span>
        <textarea aria-label="Review script" rows={5} placeholder={example} value={script}
          aria-invalid={!!error} onChange={(e) => { setScript(e.target.value); request.current = ""; setFailed(""); }} />
        Start each line with Piper: or Sage: and use up to 500 characters.
      </label>
    )}
    {(error || failed || live) && <div role="alert" className="meeting-error">
      {error || failed || "A meeting is already live. Start the review when it ends."}
    </div>}
    {preview && <p>{privateRoom ? "Only invited people" : "Everyone on this grid"} can listen live and replay the recording with its transcript.</p>}
    <div className="meeting-actions meeting-foot">
      {preview ? <>
        <button type="button" className="f-pill" disabled={busy} onClick={() => { setPreview(false); setFailed(""); }}>Edit script</button>
        <button type="button" className="f-pill is-accent" disabled={live || busy || sample} onClick={() => void start()}>
          {busy ? "Starting…" : "Start recorded review"}
        </button>
      </> : <button type="button" className="f-pill is-accent" disabled={!turns.length || !!error}
        onClick={() => setPreview(true)}>Preview review<MeetingGlyph name="next" /></button>}
    </div>
  </div>;
}

export function StopReview({ board, portal, session }: { board: string; portal: string; session: string }) {
  const [stopping, setStopping] = useState(false);
  async function stop() {
    setStopping(true);
    try {
      await api(meetingAddress(board, portal) + "/review/stop", { method: "POST", json: { sessionId: session } });
    } catch (e) {
      toast((e as Error).message || "Couldn’t stop the review.", "bad");
      setStopping(false);
    }
  }
  return <button type="button" className="f-pill huddle-stop" disabled={stopping} onClick={() => void stop()}>
    {stopping ? "Stopping…" : "Stop review"}
  </button>;
}

import { useEffect, useState } from "react";
import { clock } from "./clip";
import { CloseGlyph, PlayGlyph, StopGlyph } from "../shell/glyphs";
import type { Recording } from "./take";

export function RecordingBar({ recording, camera }: { recording: Recording; camera: boolean }) {
  const [{ phase, ms }, setStatus] = useState(recording.status);
  useEffect(() => {
    const timer = window.setInterval(() => setStatus(recording.status()), 250);
    return () => window.clearInterval(timer);
  }, [recording]);
  const paused = phase === "paused";
  const pause = paused ? "Resume recording" : "Pause recording";
  const cancel = phase === "starting" ? "Cancel recording" : "Discard recording";

  return (
    <div className="cap-recording" role="group" aria-label="Recording controls">
      {phase === "starting" || phase === "saving" ? (
        <span className="cap-pill-time" role="status">{phase === "starting" ? "Choose what to share" : "Saving video…"}</span>
      ) : (
        <>
          <i className={`cap-pill-dot${paused ? " is-paused" : ""}`} />
          <span className="cap-pill-time">
            {paused ? "Paused" : camera ? "Screen + camera" : "Recording"} <time>{clock(ms)}</time>
          </span>
          <button type="button" className="cap-chip" aria-label={pause} title={pause} onClick={() => {
            recording.togglePause();
            setStatus(recording.status());
          }}>
            {paused ? <PlayGlyph /> : (
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                <path d="M5.5 3v10m5-10v10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            )}
          </button>
          <button type="button" className="cb-act is-live" onClick={recording.stop}>
            <StopGlyph /><span>Stop and keep</span>
          </button>
        </>
      )}
      {phase !== "saving" && <button type="button" className="cap-chip" onClick={recording.discard} aria-label={cancel} title={cancel}>
        <CloseGlyph />
      </button>}
    </div>
  );
}

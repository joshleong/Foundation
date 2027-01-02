/**
 * The stage window (capture.html), which the desktop shell lays over a screen. Two uses:
 *  - a capture: the shell grabs the screen under the pointer, tells this page, and shows the window
 *    over that screen once the grab is painted here; the pick is cut out and kept;
 *  - while a recording runs (in Foundation's window or the tray's), a strip at the top of the
 *    screen that says so: its time, a place to write a note, Pause and Stop. It is kept out of what
 *    is recorded, can be moved, and can be put away without ending anything.
 * The recording itself belongs to the window it was started in (session.ts).
 */
import "@foundation/ui/tokens.css";
import "../shell/shell.css";
import "./capture.css";
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { initNight } from "@foundation/ui";
import type { FrameInfo } from "./clip";
import { LiveStrip } from "./LiveTake";
import { LOST_MS, useLive } from "./session";
import { captureEnd, captureFrame, captureInfo, captureReady, captureStrip, onShell } from "./shell";
import { Stage } from "./Stage";
import { keepPicture, type Pick } from "./take";
import { CloseGlyph } from "../shell/glyphs";

initNight();

function CaptureWindow() {
  const live = useLive();
  const [grab, setGrab] = useState<{ info: FrameInfo; url: string; bitmap: ImageBitmap } | null>(null);
  const held = useRef<string | null>(null);
  const heard = useRef(false);

  const end = (showClipboard: boolean) => {
    if (held.current) URL.revokeObjectURL(held.current);
    held.current = null;
    setGrab(null);
    void captureEnd(showClipboard);
  };

  useEffect(() => {
    let off = () => {};
    let gone = false;
    const begin = async (info: FrameInfo) => {
      try {
        const blob = await captureFrame();
        const bitmap = await createImageBitmap(blob);
        if (gone) return bitmap.close();
        if (held.current) URL.revokeObjectURL(held.current);
        held.current = URL.createObjectURL(blob);
        setGrab({ info, url: held.current, bitmap });
      } catch {
        if (!gone) end(false);
      }
    };
    void onShell<FrameInfo>("capture-begin", (info) => void begin(info)).then((stop) => (gone ? stop() : (off = stop)));
    // a grab made before this page was listening
    void captureInfo().then((info) => info && void begin(info)).catch(() => {});
    return () => {
      gone = true;
      off();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // the window the recording ran in is gone, and with it the recording: nothing is left to stop. A page made while
  // one runs (src-tauri/src/revive.rs) hasn't heard of it yet, and gives it the time a quiet one is given
  useEffect(() => {
    if (live) return void (heard.current = true);
    const t = window.setTimeout(() => void captureStrip(false).catch(() => {}), heard.current ? 0 : LOST_MS);
    return () => window.clearTimeout(t);
  }, [!live]); // eslint-disable-line react-hooks/exhaustive-deps

  if (grab) {
    const pick = async (p: Pick) => {
      const kept = await keepPicture(grab.info, grab.bitmap, p).then(() => true, () => false);
      end(kept);
    };
    return <Stage info={grab.info} frame={grab.url} onPick={(p) => void pick(p)} onCancel={() => end(false)} onPainted={() => void captureReady()} />;
  }
  if (!live) return null;
  return (
    <div className="cap-strip f-room" data-capture-strip>
      <LiveStrip live={live} note>
        <button type="button" className="cb-round" aria-label="Put this away" data-tip="Put this away. The recording goes on; the clipboard ends it too." onClick={() => void captureStrip(false, true)}>
          <CloseGlyph />
        </button>
      </LiveStrip>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CaptureWindow />
  </StrictMode>,
);

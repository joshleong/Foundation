/**
 * The stage window (capture.html): the desktop shell grabs the screen under the pointer, tells
 * this page, and shows the window over that screen once the grab is painted here. A picture is
 * cut out and kept; a video folds the window into a pill that holds Stop until it's done. Either
 * way the clip goes on the clipboard, which every Foundation window shares (store.ts).
 */
import "@foundation/ui/tokens.css";
import "./capture.css";
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { initNight } from "@foundation/ui";
import { clock, type FrameInfo } from "./clip";
import { captureEnd, captureFrame, captureInfo, capturePill, captureReady, onShell } from "./shell";
import { Stage, type StagePick } from "./Stage";
import { keepPicture, recordVideo, type Recording } from "./take";
import { CloseGlyph, StopGlyph } from "../shell/glyphs";

initNight();

function CaptureWindow() {
  const [grab, setGrab] = useState<{ info: FrameInfo; url: string; bitmap: ImageBitmap } | null>(null);
  const [rec, setRec] = useState<{ recording: Recording; since: number } | null>(null);
  const [, tick] = useState(0);
  const held = useRef<string | null>(null);

  const clear = () => {
    if (held.current) URL.revokeObjectURL(held.current);
    held.current = null;
    setGrab(null);
    setRec(null);
  };
  const end = (showClipboard: boolean) => {
    clear();
    void captureEnd(showClipboard);
  };

  useEffect(() => {
    let off = () => {};
    const begin = async (info: FrameInfo) => {
      try {
        const blob = await captureFrame();
        const bitmap = await createImageBitmap(blob);
        if (held.current) URL.revokeObjectURL(held.current);
        held.current = URL.createObjectURL(blob);
        setRec(null);
        setGrab({ info, url: held.current, bitmap });
      } catch {
        end(false);
      }
    };
    void onShell<FrameInfo>("capture-begin", (info) => void begin(info)).then((stop) => (off = stop));
    // a grab made before this page was listening
    void captureInfo().then((info) => info && void begin(info)).catch(() => {});
    return () => off();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!rec) return;
    const t = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(t);
  }, [rec]);

  const pick = async (p: StagePick) => {
    if (!grab) return;
    if (p.kind === "image") {
      await keepPicture(grab.info, grab.bitmap, p).catch(() => {});
      return end(true);
    }
    try {
      // out of the way first: the system's own picker comes next, and the recording must not show the stage
      await capturePill();
      const recording = await recordVideo({ info: grab.info, pick: p, mic: p.mic });
      setRec({ recording, since: performance.now() });
      void recording.done.then((clip) => end(!!clip)).catch(() => end(false));
    } catch {
      end(false);
    }
  };

  if (rec)
    return (
      <div className="cap-pill" data-capture-pill>
        <i className="cap-pill-dot" />
        <span className="cap-pill-time">Recording · {clock(performance.now() - rec.since)}</span>
        <button type="button" className="cb-act is-live" onClick={() => rec.recording.stop()}>
          <StopGlyph />
          <span>Stop and keep</span>
        </button>
        <button type="button" className="cap-chip" onClick={() => rec.recording.discard()} aria-label="Throw the video away">
          <CloseGlyph />
        </button>
      </div>
    );
  if (!grab) return null;
  return <Stage info={grab.info} frame={grab.url} onPick={(p) => void pick(p)} onCancel={() => end(false)} onPainted={() => void captureReady()} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CaptureWindow />
  </StrictMode>,
);

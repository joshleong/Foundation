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
import type { FrameInfo } from "./clip";
import { captureEnd, captureFrame, captureInfo, capturePill, captureReady, onShell } from "./shell";
import { Stage, type StagePick } from "./Stage";
import { keepPicture, recordVideo, type Recording } from "./take";
import { RecordingBar } from "./RecordingBar";

initNight();

function CaptureWindow() {
  const [grab, setGrab] = useState<{ info: FrameInfo; url: string; bitmap: ImageBitmap } | null>(null);
  const [rec, setRec] = useState<{ recording: Recording; camera: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = useRef<Recording | null>(null);
  const held = useRef<string | null>(null);

  const clear = () => {
    if (held.current) URL.revokeObjectURL(held.current);
    held.current = null;
    setGrab(null);
    setError(null);
    active.current = null;
    setRec(null);
  };
  const end = (showClipboard: boolean) => {
    clear();
    void captureEnd(showClipboard);
  };

  useEffect(() => {
    const listeners: Array<() => void> = [];
    let gone = false;
    const listen = (stop: () => void) => gone ? stop() : listeners.push(stop);
    const close = () => {
      if (active.current) active.current.stop();
      else end(false);
    };
    void import("@tauri-apps/api/window").then(({ getCurrentWindow }) =>
      getCurrentWindow().onCloseRequested((event) => {
        event.preventDefault();
        close();
      }),
    ).then(listen);
    window.addEventListener("pagehide", close);
    const begin = async (info: FrameInfo) => {
      try {
        const blob = await captureFrame();
        const bitmap = await createImageBitmap(blob);
        if (gone) return bitmap.close();
        if (held.current) URL.revokeObjectURL(held.current);
        held.current = URL.createObjectURL(blob);
        setRec(null);
        setGrab({ info, url: held.current, bitmap });
      } catch {
        if (!gone) end(false);
      }
    };
    void onShell<FrameInfo>("capture-begin", (info) => void begin(info)).then(listen);
    // a grab made before this page was listening
    void captureInfo().then((info) => info && void begin(info)).catch(() => {});
    return () => {
      gone = true;
      window.removeEventListener("pagehide", close);
      listeners.forEach((stop) => stop());
      active.current?.stop();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async (p: StagePick) => {
    if (!grab || active.current) {
      if (p.kind === "video") p.camera?.track.stop();
      return;
    }
    if (p.kind === "image") {
      await keepPicture(grab.info, grab.bitmap, p).catch(() => {});
      return end(true);
    }
    let lost = "";
    const recording = recordVideo({
      info: grab.info, pick: p, mic: p.mic, camera: p.camera,
      beforeShare: capturePill,
      onLost: (name) => { lost = name; },
    });
    active.current = recording;
    setRec({ recording, camera: !!p.camera });
    try {
      const clip = await recording.done;
      if (lost) setError(`${lost} disconnected. ${clip ? "Clip saved." : "No clip."}`);
      else end(!!clip);
    } catch (e) {
      if ((e as Error).name === "NotAllowedError") end(false);
      else setError((e as Error).message || "Recording failed.");
    } finally {
      active.current = null;
    }
  };

  if (error) return (
    <div className="cap-pill">
      <span className="cap-error" role="alert">{error}</span>
      <button type="button" className="cb-act" onClick={() => end(true)}>Clipboard</button>
    </div>
  );
  if (rec) return <div className="cap-pill" data-capture-pill><RecordingBar {...rec} /></div>;
  if (!grab) return null;
  return <Stage info={grab.info} frame={grab.url} onPick={(p) => void pick(p)} onCancel={() => end(false)} onPainted={() => void captureReady()} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CaptureWindow />
  </StrictMode>,
);

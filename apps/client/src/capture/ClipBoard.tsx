/**
 * The visual clipboard: what you've captured, newest first, as pictures you can pick up.
 *
 * The same board is the top bar's tool in Foundation's window and the whole of the tray's small
 * window. Press New capture (or Win+Shift+S, once that's Foundation's) and pick from the screen;
 * the capture lands here and in the Screenshots folder. Press a clip to mark it up, write on it
 * or talk over it (ClipEditor.tsx). Pull a clip off the board and it goes where you drop it: onto
 * the grid, or into another app, with its voice note and its notes.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CLIP_MIME, clipLine, clock, type Clip, type FrameInfo } from "./clip";
import { ClipEditor } from "./ClipEditor";
import { CaptureGlyph, FolderGlyph, VideoGlyph } from "./glyphs";
import { captureShell, dragClipOut, onShell, setHotkey, startCapture, type ShellInfo } from "./shell";
import { Stage, type StagePick } from "./Stage";
import { filesOf, removeClips, useClips, usePartUrl } from "./store";
import { grabWithPicker, keepPicture, recordVideo, type Recording } from "./take";
import { useVideoInputs } from "./VideoInputs";
import { RecordingBar } from "./RecordingBar";
import { CloseGlyph, MicGlyph, PenGlyph } from "../shell/glyphs";

/** this shell's answers about captures, kept current when the tray's menu changes them */
export function useCaptureShell(): ShellInfo | null {
  const [info, setInfo] = useState<ShellInfo | null>(null);
  useEffect(() => {
    let off = () => {};
    let gone = false;
    const ask = (fresh: boolean) => void captureShell(fresh).then((s) => !gone && setInfo(s));
    ask(false);
    void onShell("capture-shell", () => ask(true)).then((stop) => (gone ? stop() : (off = stop)));
    return () => {
      gone = true;
      off();
    };
  }, []);
  return info;
}

/** files for the browser's own drag, read ahead: a drag can't wait for them */
const ready = new Map<string, File[]>();
const warm = (clip: Clip) => void filesOf(clip).then((f) => ready.set(clip.id, f));

function ClipCard({ clip, native, onOpen, onError }: { clip: Clip; native: boolean; onOpen: () => void; onError: (text: string) => void }) {
  const thumb = usePartUrl(clip.id, "thumb");
  const press = useRef<{ x: number; y: number; out: boolean } | null>(null);
  const [out, setOut] = useState(false);
  return (
    <div
      className={`clip${out ? " is-out" : ""}`}
      data-clip={clip.id}
      data-clip-kind={clip.kind}
      // in a browser the page's own drag carries the files; in the desktop app the system's does (below)
      draggable={!native}
      onPointerEnter={() => !native && warm(clip)}
      onFocus={() => !native && warm(clip)}
      onDragStart={(e) => {
        // a section in this page reads the clip by its id (drop.ts); anything else that takes files gets the files
        e.dataTransfer.setData(CLIP_MIME, clip.id);
        for (const f of ready.get(clip.id) ?? []) e.dataTransfer.items.add(f);
        e.dataTransfer.effectAllowed = "copy";
        // a tick later: Chromium ends a drag whose element is restyled while it is being picked up
        window.setTimeout(() => setOut(true), 0);
      }}
      onDragEnd={() => setOut(false)}
      onPointerDown={(e) => {
        if (e.button === 0 && native) press.current = { x: e.clientX, y: e.clientY, out: false };
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (!p || p.out || Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
        p.out = true;
        setOut(true);
        void dragClipOut(clip.id, clip.name)
          .catch((err) => onError(String(err)))
          .finally(() => setOut(false));
      }}
      onPointerUp={() => (press.current = null)}
    >
      <button type="button" className="clip-face" onClick={() => !press.current?.out && onOpen()} aria-label={`Open ${clip.name}`}>
        {thumb ? <img src={thumb} alt="" draggable={false} /> : <span className="clip-blank" />}
        <span className="clip-tags">
          {clip.kind === "video" && (
            <i>
              <VideoGlyph size={12} />
              {clock(clip.ms ?? 0)}
            </i>
          )}
          {clip.voice && (
            <i>
              <MicGlyph size={12} />
              {clock(clip.voice.ms)}
            </i>
          )}
          {clip.marks.length > 0 && (
            <i>
              <PenGlyph size={12} />
              {clip.marks.length}
            </i>
          )}
        </span>
      </button>
      <span className="clip-line" data-tip={clip.name}>
        {clipLine(clip)}
      </span>
      {clip.note.trim() && <span className="clip-note">{clip.note.trim()}</span>}
      <button type="button" className="clip-off" aria-label={`Take ${clip.name} off the clipboard`} data-tip="Take it off the clipboard (its file stays in Screenshots)" onClick={() => void removeClips([clip.id])}>
        <CloseGlyph size={12} />
      </button>
    </div>
  );
}

/** a page's own stage, for a page with no desktop shell: one frame from the browser's picker, laid over the page */
function PageStage({ grab, onDone }: { grab: { info: FrameInfo; frame: ImageBitmap }; onDone: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = grab.frame.width;
    canvas.height = grab.frame.height;
    canvas.getContext("2d")!.drawImage(grab.frame, 0, 0);
    let made: string | null = null;
    canvas.toBlob((b) => b && setUrl((made = URL.createObjectURL(b))));
    return () => void (made && URL.revokeObjectURL(made));
  }, [grab]);
  if (!url) return null;
  const pick = (p: StagePick) => void keepPicture(grab.info, grab.frame, p).finally(onDone);
  return createPortal(<Stage info={grab.info} frame={url} video={false} onPick={pick} onCancel={onDone} />, document.body);
}

export function ClipBoard({ foot }: { foot?: React.ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(true);
  const clips = useClips();
  const shell = useCaptureShell();
  const native = !!shell?.native;
  const [open, setOpen] = useState<string | null>(null);
  const [grab, setGrab] = useState<{ info: FrameInfo; frame: ImageBitmap } | null>(null);
  const inputs = useVideoInputs(shown && !native && !open && !grab);
  const [rec, setRec] = useState<{ recording: Recording; camera: boolean } | null>(null);
  const active = useRef<Recording | null>(null);
  useEffect(() => {
    // Switching tools hides the pane but leaves its children mounted.
    const pane = host.current?.closest<HTMLElement>("[data-tool-body]");
    const observer = new MutationObserver(() => setShown(!pane?.hidden));
    if (pane) {
      setShown(!pane.hidden);
      observer.observe(pane, { attributes: true, attributeFilter: ["hidden"] });
    }
    const stop = () => active.current?.stop();
    window.addEventListener("pagehide", stop);
    return () => {
      observer.disconnect();
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [shown]);
  const [said, setSaid] = useState<string | null>(null);
  const canAsk = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;
  const refused = (e: unknown) => (e as { name?: string })?.name === "NotAllowedError";

  useEffect(() => {
    let off = () => {};
    void onShell<string>("capture-error", setSaid).then((stop) => (off = stop));
    return () => off();
  }, []);

  const capture = async () => {
    setSaid(null);
    inputs.off();
    if (native) return void startCapture("image").catch((e) => setSaid(String(e)));
    try {
      setGrab(await grabWithPicker());
    } catch (e) {
      // closing the picker is an answer, not a failure
      if (!refused(e)) setSaid(`The screen couldn't be read: ${(e as Error).message}`);
    }
  };
  const record = () => {
    if (active.current) return;
    setSaid(null);
    if (native) return void startCapture("video").catch((e) => setSaid(String(e)));
    const sources = inputs.take();
    if (!sources) return;
    const recording = recordVideo({
      ...sources,
      onLost: (name) => setSaid(`${name} disconnected. Recording stopped.`),
    });
    active.current = recording;
    setRec({ recording, camera: !!sources.camera });
    void recording.done.catch((e) => {
      if (!refused(e)) setSaid(`Video stopped. ${(e as Error).message}`);
    }).finally(() => {
      active.current = null;
      setRec(null);
    });
  };

  const at = clips.find((c) => c.id === open);
  if (at) return <ClipEditor clip={at} onBack={() => setOpen(null)} />;

  return (
    <div ref={host} className="clipboard-board" data-clipboard>
      <div className="cb-acts">
        {rec ? (
          <RecordingBar {...rec} />
        ) : (
          <>
            <button type="button" className="cb-act is-main" onClick={() => void capture()} disabled={!native && !canAsk} data-capture-new>
              <CaptureGlyph />
              <span>New capture</span>
              {shell?.hotkey && <kbd>Win Shift S</kbd>}
            </button>
            <button type="button" className="cb-act" onClick={record} disabled={!native && (!canAsk || !inputs.ready)} data-tip="Record the screen with optional camera and voice">
              <VideoGlyph />
              <span>Video</span>
            </button>
          </>
        )}
      </div>
      {!native && canAsk && !rec && shown && inputs.controls}
      {shell && !shell.hotkey && shell.native && (
        <div className="cb-offer">
          <span>
            Use <kbd>Win</kbd> <kbd>Shift</kbd> <kbd>S</kbd> for this, in place of the Snipping Tool?
          </span>
          <button type="button" className="cb-act" onClick={() => void setHotkey(true)}>
            Use it
          </button>
        </div>
      )}
      {said && (
        <p className="cb-said" role="status">
          {said}
        </p>
      )}
      {rec ? null : clips.length === 0 ? (
        <p className="cb-empty">
          Nothing captured yet. A capture lands here{shell ? " and in your Screenshots folder" : ""}; pull it onto the grid or into another app, with your notes and voice.
        </p>
      ) : (
        <div className="cb-clips" role="list" aria-label="Captures">
          {clips.map((c) => (
            <ClipCard key={c.id} clip={c} native={native} onOpen={() => setOpen(c.id)} onError={setSaid} />
          ))}
        </div>
      )}
      {shell?.screenshots && clips.length > 0 && (
        <p className="cb-where" data-tip={shell.screenshots}>
          <FolderGlyph size={12} />
          Kept in Screenshots
        </p>
      )}
      {foot}
      {grab && <PageStage grab={grab} onDone={() => setGrab(null)} />}
    </div>
  );
}

/**
 * What the bar's media tool opens into (2026-12-27, Josh: "the media icon perhaps opens up liquid glass morphism like to
 * more options, or a place to upload icons into the clipboard"; "I want to be able to select an area to record"): the
 * ways in (a file, a part of the screen as a picture or a recording, a voice or a video note), and under them the clipboard itself, whose captures go
 * onto the section with a press. Pictures dropped or pasted here are kept on the clipboard, not put on the grid.
 *
 * The tray itself reads nothing: the screen, the microphone and the camera are asked for by the capture stage, the
 * clipboard's recorder (with what was last chosen there) and the note recorder, on the person's own press.
 */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ToolArt, type ToolArtId } from "../components/ToolArt";
import type { Clip, FrameInfo } from "../capture/clip";
import { dropClip } from "../capture/drop";
import { PageStage } from "../capture/RecorderHost";
import { readChoices, withChoices } from "../capture/choices";
import { getLive, startSession } from "../capture/session";
import { captureShell, startCapture } from "../capture/shell";
import { findEngines } from "../capture/speech";
import { useClips, usePartUrl } from "../capture/store";
import { grabWithPicker, keepFiles, keepPicture } from "../capture/take";
import { openNoteRecorder } from "../notes/open";
import { setUi } from "../state/ui";
import { GRID_TOOLS } from "./gridTools";
import "./mediaTray.css";

const SHELF = 12;

function ClipChip({ clip, onPick }: { clip: Clip; onPick: () => void }) {
  const url = usePartUrl(clip.id, "thumb");
  const name = clip.title?.trim() || clip.name;
  return (
    <button type="button" className="mt-clip" data-tray-clip={clip.id} aria-label={`Put ${name} on the grid`} data-tip={name} onClick={onPick}>
      {url && <img src={url} alt="" draggable={false} />}
    </button>
  );
}

/** the tray's own content; the bar places it (MediaTray) and the design page shows it still */
export function MediaTrayBody({ sectionId, close, onGrab }: { sectionId: string; close: () => void; onGrab?: (g: { info: FrameInfo; frame: HTMLCanvasElement }) => void }) {
  const clips = useClips().filter((c) => c.kind !== "audio").slice(0, SHELF);
  const [over, setOver] = useState(false);
  const [said, setSaid] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const keep = async (files: File[]) => {
    if (!files.length) return;
    setSaid("");
    try {
      const { kept, refused } = await keepFiles(files);
      setSaid([kept && `${kept} on the clipboard`, refused && `${refused} not kept: only pictures go on the clipboard, ten at a time`].filter(Boolean).join(". "));
    } catch (e) {
      setSaid((e as Error).message);
    }
  };
  const keepNow = useRef(keep);
  keepNow.current = keep;
  // ⌘V while the tray is open is for its shelf, not the grid behind it
  useEffect(() => {
    if (!onGrab) return;
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (!files.length) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      void keepNow.current(files);
    };
    window.addEventListener("paste", paste, true);
    return () => window.removeEventListener("paste", paste, true);
  }, [!onGrab]); // eslint-disable-line react-hooks/exhaustive-deps

  const area = async () => {
    try {
      if ((await captureShell())?.native) {
        close();
        return await startCapture();
      }
      const { info, frame: picture } = await grabWithPicker();
      const frame = document.createElement("canvas");
      frame.width = picture.width;
      frame.height = picture.height;
      frame.getContext("2d")!.drawImage(picture, 0, 0);
      picture.close();
      onGrab?.({ info, frame });
    } catch (e) {
      // closing the picker is an answer, not a failure
      if ((e as { name?: string }).name !== "NotAllowedError") setSaid(`The screen couldn't be read: ${(e as Error).message}`);
    }
  };
  /** with the microphone, the sound and the countdown last chosen on the clipboard, which opens beside it to say how it goes */
  const recordArea = async () => {
    setUi({ tool: "capture" });
    if (getLive()) return;
    // the browser asks which screen only while this press is fresh: what writes the words down has a moment to answer
    const engines = await Promise.race([findEngines(), new Promise<null>((r) => setTimeout(() => r(null), 1500))]);
    startSession(withChoices(readChoices(), engines, { kind: "video", area: true }));
  };
  const then = (run: () => void) => () => {
    close();
    run();
  };
  const ways: Array<{ art: ToolArtId; name: string; tip: string; run: () => void }> = [
    { art: "media", name: "File", tip: "Upload an image, a video or a file onto the grid", run: then(() => GRID_TOOLS.media.run(sectionId)) },
    { art: "area", name: "Screen area", tip: "Pick a part of the screen; it goes on the clipboard", run: () => void area() },
    { art: "record-area", name: "Record area", tip: "Record a part of the screen; it goes on the clipboard", run: then(() => void recordArea()) },
    { art: "video", name: "Video note", tip: "Record a video note here", run: then(() => openNoteRecorder(sectionId, "video")) },
    { art: "voice", name: "Voice note", tip: "Record a voice note here", run: then(() => openNoteRecorder(sectionId)) },
  ];
  return (
    <>
      <div className="mt-ways">
        {ways.map((w) => (
          <button key={w.name} type="button" className="mt-way" data-tray-way={w.art} data-tip={w.tip} onClick={w.run}>
            <ToolArt tool={w.art} size={24} />
            <span>{w.name}</span>
          </button>
        ))}
      </div>
      <div
        className={"mt-shelf" + (over ? " is-over" : "")}
        data-tray-shelf
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "copy";
          setOver(true);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
          void keep([...e.dataTransfer.files]);
        }}
      >
        <header>
          <b>Clipboard</b>
          <button type="button" data-tray-keep onClick={() => picker.current?.click()}>Add pictures</button>
          <button type="button" data-tray-open onClick={then(() => setUi({ tool: "capture" }))}>Open</button>
        </header>
        {clips.length ? (
          <div className="mt-clips">
            {clips.map((c) => <ClipChip key={c.id} clip={c} onPick={then(() => void dropClip(sectionId, c.id))} />)}
          </div>
        ) : (
          <p>Drop or paste pictures and icons here to keep them for later.</p>
        )}
        {said && <p role="status">{said}</p>}
        <input
          ref={picker}
          type="file"
          accept="image/*"
          multiple
          hidden
          data-tray-files
          onChange={(e) => {
            void keep([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      </div>
    </>
  );
}

export function MediaTray({ anchor, sectionId, close }: { /** the bar's media button while the tray is open */ anchor: HTMLElement | null; sectionId: string; close: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [grab, setGrab] = useState<{ info: FrameInfo; frame: HTMLCanvasElement } | null>(null);
  const shut = useRef(close);
  shut.current = close;

  // it stands over the button it came out of, inside the window
  useLayoutEffect(() => {
    const el = box.current;
    if (!anchor || !el) return;
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const w = el.offsetWidth;
      const mid = r.left + r.width / 2;
      const left = Math.max(8, Math.min(mid - w / 2, window.innerWidth - w - 8));
      el.style.left = `${left}px`;
      el.style.bottom = `${window.innerHeight - r.top + 12}px`;
      el.style.transformOrigin = `${mid - left}px 100%`;
    };
    place();
    el.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchor]);

  useEffect(() => {
    if (!anchor || grab) return;
    const press = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (!box.current?.contains(t) && !anchor.contains(t)) shut.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      shut.current();
      anchor.focus({ preventScroll: true });
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [anchor, grab]);

  return (
    <>
      {createPortal(
        <AnimatePresence>
          {anchor && (
            <motion.div
              ref={box}
              className="media-tray"
              role="dialog"
              aria-label="Add media"
              data-media-tray
              initial={{ opacity: 0, scale: 0.35, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.6, y: 12, transition: { duration: 0.14 } }}
              transition={{ type: "spring", stiffness: 420, damping: 30, mass: 0.8 }}
            >
              <MediaTrayBody sectionId={sectionId} close={close} onGrab={setGrab} />
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
      {grab && <PageStage frame={grab.frame} info={grab.info} onPick={(p) => void keepPicture(grab.info, grab.frame, p).finally(() => setGrab(null))} onCancel={() => setGrab(null)} />}
    </>
  );
}

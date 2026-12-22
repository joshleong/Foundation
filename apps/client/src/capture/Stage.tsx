/**
 * The stage: a grabbed screen, held still, to pick a capture from.
 *
 * Three ways to pick, on one bar: pull a region with the reticle, press a window, or take the
 * whole screen; and whether the pick is kept as a picture or recorded as a video. The screen
 * outside the pick is dimmed, the pick is at full light, and its size rides beside the pointer.
 * Esc leaves with nothing taken.
 *
 * Pure: it's given the screen and says what was picked. The shell's stage window
 * (captureWindow.tsx), a page's own overlay (ClipBoard.tsx) and the design page all draw this.
 */
import { useEffect, useRef, useState } from "react";
import { MIN_PICK, rectOf, windowAt, type ClipKind, type FrameInfo, type PickMode, type Rect } from "./clip";
import type { Pick, VideoInputs } from "./take";
import { useVideoInputs } from "./VideoInputs";
import { CameraGlyph } from "../shell/glyphs";
import { RegionGlyph, ScreenGlyph, VideoGlyph, WindowGlyph } from "./glyphs";

const MODES: Array<{ id: PickMode; name: string; key: string; glyph: React.ReactNode; hint: string }> = [
  { id: "region", name: "Region", key: "R", glyph: <RegionGlyph />, hint: "Pull a rectangle" },
  { id: "window", name: "Window", key: "W", glyph: <WindowGlyph />, hint: "Press a window" },
  { id: "screen", name: "Screen", key: "S", glyph: <ScreenGlyph />, hint: "Press anywhere for the whole screen" },
];

export type StagePick = Pick & ({ kind: "image" } | ({ kind: "video" } & VideoInputs));

export function Stage({
  info,
  frame,
  onPick,
  onCancel,
  onPainted,
  video = true,
  inPlace = false,
  start,
}: {
  info: FrameInfo;
  /** the grabbed screen's address */
  frame: string;
  onPick: (pick: StagePick) => void;
  onCancel: () => void;
  /** the screen has been drawn: the shell shows the window only now */
  onPainted?: () => void;
  /** whether a video can be asked for here */
  video?: boolean;
  /** drawn inside a page (the design page) and not over a screen */
  inPlace?: boolean;
  start?: { mode?: PickMode; pull?: Rect; at?: { x: number; y: number } };
}) {
  const root = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<PickMode>(start?.mode ?? "region");
  const [kind, setKind] = useState<ClipKind>(video ? info.kind : "image");
  const inputs = useVideoInputs(kind === "video" && !inPlace);
  /** the pointer, in the screen's pixels */
  const [at, setAt] = useState<{ x: number; y: number } | null>(start?.at ?? null);
  const [pull, setPull] = useState<{ ax: number; ay: number } | null>(null);
  const [held, setHeld] = useState<Rect | null>(start?.pull ?? null);

  useEffect(() => {
    setKind(video ? info.kind : "image");
    setPull(null);
    if (!start) setHeld(null);
  }, [info.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** a pointer event's place in the screen's pixels */
  const px = (e: { clientX: number; clientY: number }) => {
    const r = root.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * info.width, y: ((e.clientY - r.top) / r.height) * info.height };
  };

  const whole: Rect = { x: 0, y: 0, w: info.width, h: info.height };
  const under = mode === "window" && at ? windowAt(info.windows, at.x, at.y) : null;
  const lit: Rect | null = mode === "region" ? held : mode === "window" ? under : whole;
  const take = (mode: PickMode, rect: Rect, win = under) => {
    const pick = { mode, rect, win: mode === "window" ? win : null };
    if (kind === "image") return onPick({ ...pick, kind });
    if (inPlace) return;
    const sources = inputs.take();
    if (sources) onPick({ ...pick, kind, ...sources });
  };

  useEffect(() => {
    if (inPlace) return;
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key === "Escape") return onCancel();
      if (e.target instanceof HTMLElement && e.target.closest("button, select, input")) return;
      if (e.key === "Enter") return take("screen", whole);
      const m = MODES.find((x) => x.key.toLowerCase() === k);
      if (m) setMode(m.id);
      else if (k === "v" && video) setKind((v) => (v === "video" ? "image" : "video"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // percentages of the stage, so the drawing holds at any size the window is
  const pc = (r: Rect) => ({ left: `${(r.x / info.width) * 100}%`, top: `${(r.y / info.height) * 100}%`, width: `${(r.w / info.width) * 100}%`, height: `${(r.h / info.height) * 100}%` });
  const label = lit && (mode !== "screen" || !at) ? `${lit.w} × ${lit.h}` : mode === "screen" ? `${info.width} × ${info.height}` : null;

  return (
    <div
      ref={root}
      className={`cap-stage is-${mode}${inPlace ? " is-in-place" : ""}${pull ? " is-pulling" : ""}`}
      data-capture-stage
      onPointerMove={(e) => {
        if (!pull && (e.target as HTMLElement).closest("[data-capture-bar]")) return setAt(null);
        const p = px(e);
        setAt(p);
        if (pull) setHeld(rectOf(pull.ax, pull.ay, p.x, p.y, info.width, info.height));
      }}
      onPointerLeave={() => !pull && setAt(null)}
      onPointerDown={(e) => {
        if (e.button !== 0 || (e.target as HTMLElement).closest("[data-capture-bar]")) return;
        const p = px(e);
        if (mode !== "region") return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setPull({ ax: p.x, ay: p.y });
        setHeld(rectOf(p.x, p.y, p.x, p.y, info.width, info.height));
      }}
      onPointerUp={(e) => {
        if (e.button !== 0 || (e.target as HTMLElement).closest("[data-capture-bar]")) return;
        const p = px(e);
        if (mode === "screen") return take("screen", whole);
        if (mode === "window") return void (under && take("window", { x: under.x, y: under.y, w: under.w, h: under.h }));
        if (!pull) return;
        const r = rectOf(pull.ax, pull.ay, p.x, p.y, info.width, info.height);
        setPull(null);
        if (r.w < MIN_PICK || r.h < MIN_PICK) return setHeld(null);
        take("region", r);
      }}
      onContextMenu={(e) => (e.preventDefault(), onCancel())}
    >
      <img className="cap-screen" src={frame} alt="" draggable={false} onLoad={(e) => void e.currentTarget.decode().catch(() => {}).then(() => onPainted?.())} />
      {/* the dimming is one sheet with the pick cut out of it: a very wide outline around the pick's box */}
      <div className={`cap-lit${lit ? "" : " is-none"}${lit && lit.y + lit.h > info.height * 0.92 ? " is-low" : ""}`} style={lit ? pc(lit) : undefined} data-capture-pick>
        {lit && label && <span className="cap-size">{label}</span>}
        {mode === "window" && under && <span className="cap-what">{under.app ? `${under.app} · ${under.title}` : under.title}</span>}
      </div>
      {mode === "region" && at && !pull && (
        <>
          <i className="cap-hair is-x" style={{ top: `${(at.y / info.height) * 100}%` }} />
          <i className="cap-hair is-y" style={{ left: `${(at.x / info.width) * 100}%` }} />
        </>
      )}
      <div className="cap-bar" data-capture-bar role="toolbar" aria-label="Capture">
        <div className="cap-seg" role="radiogroup" aria-label="What to capture">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="radio" aria-label={m.name} aria-checked={mode === m.id} className={mode === m.id ? "is-on" : ""} onClick={() => setMode(m.id)} data-tip={`${m.hint} (${m.key})`}>
              {m.glyph}
              <span>{m.name}</span>
            </button>
          ))}
        </div>
        {video && (
          <div className="cap-seg" role="radiogroup" aria-label="Keep it as">
            <button type="button" role="radio" aria-label="Picture" aria-checked={kind === "image"} className={kind === "image" ? "is-on" : ""} onClick={() => setKind("image")} data-tip="A picture">
              <CameraGlyph />
              <span>Picture</span>
            </button>
            <button type="button" role="radio" aria-label="Video" aria-checked={kind === "video"} className={kind === "video" ? "is-on" : ""} onClick={() => setKind("video")} data-tip="A video, until you press Stop (V)">
              <VideoGlyph />
              <span>Video</span>
            </button>
          </div>
        )}
        {kind === "video" && !inPlace && inputs.controls}
        {kind === "video" && inPlace && <span className="cap-hint">Try video on the board below</span>}
        {(!inPlace || kind === "image") && <span className="cap-hint">{MODES.find((m) => m.id === mode)!.hint}</span>}
        <button type="button" className="cap-chip" onClick={onCancel} data-tip="Leave with nothing taken">
          <kbd>Esc</kbd>
        </button>
      </div>
    </div>
  );
}

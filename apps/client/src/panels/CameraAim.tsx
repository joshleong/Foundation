/**
 * Aiming a camera that can move itself (2026-12-22, Josh: "when it detects a camera that has the ability to control
 * itself offer those controls in the interface as well to move it around"; 2026-12-24: they "should show up as a pill
 * overlay when I roll-over my camera view"). One pill, everywhere: turn, tilt, straight ahead, zoom and, for an Insta360
 * Link in the desktop app, Follow me. It rises over my own picture while it is pointed at (HuddleCall.tsx, a tile;
 * MeetingPortals.tsx, a portal out on the grid), stands on the picture in the call tray (shell/HuddleTray.tsx), where
 * the picture itself can be dragged too, and is a line of the devices menu (DeviceChip.tsx). Only while my camera is on and can
 * move. docs/design-log.md, "The camera's pill".
 *
 * My picture is mirrored, as it is everywhere I see myself, so its left is the camera's right.
 */

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { isLink } from "../lib/cameraFollow";
import { moverOf, type CameraMover } from "../lib/cameraMove";
import { CentreGlyph, FollowGlyph, svg } from "./callGlyphs";
import "./cameraAim.css";

export interface Aim {
  mover: Pick<CameraMover, "subscribe" | "snapshot" | "times" | "move" | "nudge" | "zoomBy" | "centre" | "setFollow">;
  picture: MediaStream | null;
}

/** across the picture, in arc seconds, at its widest: about what a webcam sees */
const ACROSS = 70 * 3600;

const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

export function CameraAim({ aim }: { aim: Aim }) {
  const { mover, picture } = aim;
  const { range, at, follow, error } = useSyncExternalStore(mover.subscribe, mover.snapshot);
  const video = useRef<HTMLVideoElement>(null);
  const drag = useRef<{ x: number; y: number; pan: number; tilt: number; perPx: number } | null>(null);
  useEffect(() => {
    if (video.current && video.current.srcObject !== picture) video.current.srcObject = picture;
  }, [picture]);

  const turns = Boolean(range.pan || range.tilt);
  const label = picture?.getVideoTracks()[0]?.label ?? "";

  return (
    <div className="camera-aim" role="group" aria-label="Aim the camera" data-camera-aim>
      <div className="camera-aim-view">
        <div
          className={"camera-aim-picture" + (turns ? " is-draggable" : "")}
          tabIndex={turns ? 0 : undefined}
          role={turns ? "application" : undefined}
          aria-label={turns ? "Your picture: drag it, or use the arrow keys, to aim the camera" : "Your picture"}
          onKeyDown={(e) => turnByKey(e, range, mover)}
          onPointerDown={(e) => {
            if (!turns || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const across = Math.min(ACROSS, range.pan ? (range.pan.max - range.pan.min) / 2 : ACROSS) / (mover.times ?? 1);
            drag.current = { x: e.clientX, y: e.clientY, pan: at.pan ?? 0, tilt: at.tilt ?? 0, perPx: across / e.currentTarget.getBoundingClientRect().width };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d) void mover.move({ pan: d.pan + (e.clientX - d.x) * d.perPx, tilt: d.tilt + (e.clientY - d.y) * d.perPx });
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          <video ref={video} autoPlay muted playsInline />
        </div>
        <CameraPill mover={mover} />
      </div>
      {!error && follow === null && isLink(label) && <p className="camera-aim-note">Still turning by itself? Its tracking is on: tap the key on the camera to stop it.</p>}
    </div>
  );
}

function turnByKey(e: React.KeyboardEvent, range: { pan?: unknown; tilt?: unknown }, mover: Aim["mover"]) {
  const k = KEYS[e.key];
  if (!k || !(range.pan || range.tilt)) return;
  e.preventDefault();
  e.stopPropagation();
  // as seen in the mirrored picture: left on screen is the camera's right
  void mover.nudge(-k[0], k[1]);
}

/** out of an opened pill this long, and it folds again */
const FOLD_MS = 900;

/** Every control of a camera that can move, in one line of glass over its picture. What the camera can't do isn't there,
 * and the narrower the picture, the less of it is (cameraAim.css): over a small one it is folded to Follow me and a key
 * that opens the rest (2026-12-26, Josh: "collapse to a smaller version when the pulled out version of the video is
 * small, and expand to a larger version as the video is increased in size"). */
export function CameraPill({ mover }: { mover: Aim["mover"] }) {
  const { range, follow, error } = useSyncExternalStore(mover.subscribe, mover.snapshot);
  const turns = Boolean(range.pan || range.tilt);
  const [open, setOpen] = useState(false);
  const fold = useRef<number | undefined>(undefined);
  const stay = () => window.clearTimeout(fold.current);
  useEffect(() => stay, []);
  const parts: ReactNode[] = [];
  if (turns) parts.push(<div key="turn" className="camera-pill-part is-turn">
    {range.pan && <Nudge icon="M9.5 4L5.5 8l4 4" label="Look left" go={() => void mover.nudge(1, 0)} />}
    {range.tilt && <Nudge icon="M4 9.5L8 5.5l4 4" label="Look up" go={() => void mover.nudge(0, 1)} />}
    <button type="button" className="camera-pill-btn" aria-label="Centre the camera" data-tip="Straight ahead, zoomed out" onClick={() => void mover.centre()}><CentreGlyph /></button>
    {range.tilt && <Nudge icon="M4 6.5l4 4 4-4" label="Look down" go={() => void mover.nudge(0, -1)} />}
    {range.pan && <Nudge icon="M6.5 4l4 4-4 4" label="Look right" go={() => void mover.nudge(-1, 0)} />}
  </div>);
  if (range.zoom) parts.push(<div key="zoom" className="camera-pill-part is-zoom">
    <Nudge icon="M4 8h8" label="Zoom out" go={() => void mover.zoomBy(-1)} />
    <output aria-label="Zoom">{mover.times === null ? "" : `${mover.times.toFixed(1)}×`}</output>
    <Nudge icon="M4 8h8M8 4v8" label="Zoom in" go={() => void mover.zoomBy(1)} />
  </div>);
  if (follow !== null) parts.push(<div key="follow" className="camera-pill-part is-follow">
    <button type="button" className="camera-pill-btn is-follow" aria-label="Follow me" aria-pressed={follow}
      data-tip={follow ? "It turns to keep you in the picture. Press to hold it still" : "Follow me: it turns to keep you in the picture"}
      onClick={() => void mover.setFollow(!follow).catch(() => {})}><FollowGlyph /></button>
  </div>);
  if (turns || range.zoom) parts.push(<div key="more" className="camera-pill-part is-more">
    <button type="button" className="camera-pill-btn" aria-label="Aim the camera" aria-expanded={open} data-tip={open ? undefined : "Aim the camera"}
      onClick={() => setOpen(!open)}><AimGlyph /></button>
  </div>);
  return (
    // its presses are the camera's: they never pick up the card or the portal under it
    <div className="camera-pill-over" data-touch-own onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      {error && <p className="camera-pill-error" role="alert">{error}</p>}
      <div className="camera-pill f-glass" data-far-rest role="toolbar" aria-label="Move the camera" data-camera-pill data-open={open || undefined}
        onPointerEnter={stay} onPointerLeave={(e) => { if (open && e.pointerType === "mouse") fold.current = window.setTimeout(() => setOpen(false), FOLD_MS); }}
        onKeyDown={(e) => {
          if (open && e.key === "Escape") { e.stopPropagation(); setOpen(false); } else turnByKey(e, range, mover);
        }}>{parts}</div>
    </div>
  );
}

/** The pill for my own live picture; nothing for a camera that can't move */
export function SelfCameraPill({ stream }: { stream?: MediaStream | null }) {
  const mover = moverOf(stream?.getVideoTracks()[0]);
  return mover && <CameraPill mover={mover} />;
}

/** an arrow, or a step of zoom: one press is one nudge; held, it keeps going */
function Nudge({ icon, label, go }: { icon: string; label: string; go(): void }) {
  const latest = useRef(go);
  latest.current = go;
  const timer = useRef<number | undefined>(undefined);
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);
  return (
    <button
      type="button"
      className="camera-pill-btn"
      aria-label={label}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        stop();
        latest.current();
        const again = () => {
          latest.current();
          timer.current = window.setTimeout(again, 120);
        };
        timer.current = window.setTimeout(again, 350);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      // the keyboard's press (a pointer's was taken above)
      onClick={(e) => e.detail === 0 && go()}
    >
      <svg {...svg}>
        <path d={icon} />
      </svg>
    </button>
  );
}

export function AimGlyph() {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 3.5l2-2 2 2M6 12.5l2 2 2-2M3.5 6l-2 2 2 2M12.5 6l2 2-2 2" />
      <circle cx="8" cy="8" r="1" />
    </svg>
  );
}

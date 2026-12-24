/**
 * Aiming a camera that can move itself (2026-12-22, Josh: "when it detects a camera that has the ability to control
 * itself offer those controls in the interface as well to move it around"). My picture is the control: drag it and
 * the camera follows; the arrows and the arrow keys nudge it, held they keep going; then zoom, Centre, and for an
 * Insta360 Link in the desktop app, Follow me. Drawn in the call tray (shell/HuddleTray.tsx) and in the device
 * chip's picker (DeviceChip.tsx), only while my camera is on and can move. DESIGN.md, "Call tray".
 *
 * My picture is mirrored, as it is everywhere I see myself, so its left is the camera's right.
 */

import { useEffect, useRef, useSyncExternalStore } from "react";
import { isLink } from "../lib/cameraFollow";
import type { CameraMover } from "../lib/cameraMove";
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
  const zoom = range.zoom;
  // as seen in the mirrored picture: left on screen is the camera's right
  const look = (left: number, up: number) => void mover.nudge(left, up);
  const label = picture?.getVideoTracks()[0]?.label ?? "";

  return (
    <div
      className="camera-aim"
      role="group"
      aria-label="Aim the camera"
      data-camera-aim
      onKeyDown={(e) => {
        const k = KEYS[e.key];
        if (!k || !turns || e.target instanceof HTMLInputElement) return;
        e.preventDefault();
        e.stopPropagation();
        look(-k[0], k[1]);
      }}
    >
      <div className="camera-aim-row">
        <div
          className={"camera-aim-picture" + (turns ? " is-draggable" : "")}
          tabIndex={turns ? 0 : undefined}
          role={turns ? "application" : undefined}
          aria-label={turns ? "Your picture: drag it, or use the arrow keys, to aim the camera" : "Your picture"}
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
        <div className="camera-aim-side">
          {turns && (
            <div className="camera-aim-pad">
              {range.tilt && <Nudge way="up" label="Look up" go={() => look(0, 1)} />}
              {range.pan && <Nudge way="left" label="Look left" go={() => look(1, 0)} />}
              <button type="button" className="camera-aim-btn is-centre" aria-label="Centre the camera" data-tip="Centre: straight ahead, zoomed out" onClick={() => void mover.centre()}>
                <span aria-hidden />
              </button>
              {range.pan && <Nudge way="right" label="Look right" go={() => look(-1, 0)} />}
              {range.tilt && <Nudge way="down" label="Look down" go={() => look(0, -1)} />}
            </div>
          )}
          {follow !== null && (
            <button
              type="button"
              className={"f-pill camera-aim-follow" + (follow ? " is-primary" : "")}
              aria-pressed={follow}
              data-tip={follow ? "It turns to keep you in the picture. Press to hold it still" : "The camera turns to keep you in the picture"}
              onClick={() => void mover.setFollow(!follow).catch(() => {})}
            >
              Follow me
            </button>
          )}
        </div>
      </div>
      {zoom && (
        <label className="camera-aim-zoom">
          <span>Zoom</span>
          <input type="range" min={zoom.min} max={zoom.max} step={zoom.step} value={at.zoom ?? zoom.min} onChange={(e) => void mover.move({ zoom: Number(e.target.value) })} />
          <output>{mover.times === null ? "" : `${mover.times.toFixed(1)}×`}</output>
        </label>
      )}
      {error ? (
        <p className="camera-aim-note" role="alert">
          {error}
        </p>
      ) : (
        follow === null && isLink(label) && <p className="camera-aim-note">Still turning by itself? Its tracking is on: tap the key on the camera to stop it.</p>
      )}
    </div>
  );
}

/** an arrow: one press is one nudge; held, it keeps going */
function Nudge({ way, label, go }: { way: "up" | "down" | "left" | "right"; label: string; go(): void }) {
  const latest = useRef(go);
  latest.current = go;
  const timer = useRef<number | undefined>(undefined);
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);
  return (
    <button
      type="button"
      className={`camera-aim-btn is-${way}`}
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
      <svg width={12} height={12} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3 7.5l3-3 3 3" />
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

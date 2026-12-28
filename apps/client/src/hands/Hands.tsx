/**
 * The hand button in the bottom bar, the camera's small picture while it is on, and a ring for each hand
 * (2026-12-24, Josh: "I also like how he used the camera and finger gestures to help control the interface").
 */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { camera } from "../state/camera";
import { toast } from "../state/ui";
import type { Reading } from "./gesture";
import { handsNow, onHands, onReading, startHands, stopHands, type HandsState } from "./session";
import "./hands.css";

const HandGlyph = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M5.2 8.6V3.4a1 1 0 0 1 2 0V7M7.2 7V2.4a1 1 0 0 1 2 0V7M9.2 7.2V3.3a1 1 0 0 1 2 0v4.6M11.2 7.9V5.4a1 1 0 0 1 2 0v4.2a4.6 4.6 0 0 1-4.6 4.6c-1.7 0-2.8-.7-3.7-2.1L2.6 8.7a1 1 0 0 1 1.7-1.1l.9 1.2" />
  </svg>
);

/** a hand's ring: wide when it is open, closing with the pinch, full while it holds */
export const HandRing = ({ close, held, children }: { close: number; held: boolean; children?: ReactNode }) => (
  <span className="hand-ring" data-held={held || undefined} style={{ ["--close" as string]: close }}>{children}</span>
);

/** the camera's picture as a mirror, so a person sees what is seen, and what to do */
export function HandsCard({ state, seen, video, stop }: { state: HandsState["state"]; seen: number; video?: ReactNode; stop?: () => void }) {
  const words = state === "starting" ? "Starting the camera…" : seen === 0 ? "Hold a hand up to the camera" : seen === 1 ? "Pinch to carry a card or pull the grid" : "Pinch with both to zoom";
  return (
    <div className="hands-card f-glass" role="region" aria-label="Hand control">
      <span className="hands-mirror">{video}</span>
      <span className="hands-words" role="status">{words}</span>
      <button type="button" className="f-pill" onClick={stop} disabled={!stop}>Stop</button>
    </div>
  );
}

function Mirror({ track }: { track: MediaStreamTrack }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current!;
    v.srcObject = new MediaStream([track]);
    void v.play().catch(() => {});
    return () => void (v.srcObject = null);
  }, [track]);
  return <video ref={ref} muted playsInline aria-hidden />;
}

/** the rings follow the readings by themselves: a camera's picture never renders the page */
function Cursors({ count }: { count(n: number): void }) {
  const rings = [useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null)];
  useEffect(() => {
    let last = -1;
    return onReading((r: Reading) => {
      if (r.cursors.length !== last) count((last = r.cursors.length));
      rings.forEach(({ current: el }, i) => {
        const c = r.cursors[i];
        if (!el) return;
        el.toggleAttribute("data-shown", !!c);
        if (!c) return;
        el.style.transform = `translate3d(${camera.left + c.x * camera.width}px, ${camera.top + c.y * camera.height}px, 0)`;
        const ring = el.firstElementChild as HTMLElement;
        ring.style.setProperty("--close", c.close.toFixed(3));
        ring.toggleAttribute("data-held", c.held);
      });
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="hand-cursors" aria-hidden>
      {rings.map((ref, i) => <span key={i} ref={ref} className="hand-cursor"><HandRing close={0} held={false} /></span>)}
    </div>
  );
}

export function HandsButton() {
  const s = useSyncExternalStore(onHands, handsNow);
  const [seen, setSeen] = useState(0);
  const on = s.state !== "off";
  useEffect(() => {
    if (s.state === "off" && s.message) toast(s.message, "warn");
  }, [s]);
  // the grid is gone, and the camera with it
  useEffect(() => () => stopHands(), []);
  useEffect(() => {
    if (!on) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") stopHands();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [on]);
  const track = s.state === "off" ? undefined : s.track;
  return (
    <>
      <button type="button" className={`hud-round f-glass hands-button${on ? " is-on" : ""}`} aria-pressed={on} aria-label={on ? "Stop hand control" : "Control the grid with your hands"}
        data-tip={on ? "Stop hand control · Esc" : "Move the grid with your hands · Uses the camera, on this device only"} data-hands-button onClick={() => (on ? stopHands() : void startHands())}>
        <HandGlyph />
      </button>
      {createPortal(
        <>
          {on && <Cursors count={setSeen} />}
          <AnimatePresence>
            {on && (
              <motion.div className="hands-place" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8, transition: { duration: 0.14 } }} transition={{ type: "spring", stiffness: 300, damping: 28 }}>
                <HandsCard state={s.state} seen={seen} video={track && <Mirror track={track} />} stop={() => stopHands()} />
              </motion.div>
            )}
          </AnimatePresence>
        </>,
        document.body,
      )}
    </>
  );
}

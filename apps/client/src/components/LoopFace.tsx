/**
 * A loop as it is drawn (2026-12-23): its still at once, and over it the silent video while it has its turn
 * (lib/loops.ts). The still is the video's first frame, so one becomes the other without a jump, and neither moves
 * anything around it. The video exists only while it plays: a decoder is given back the moment its turn ends.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFileSrc } from "../lib/fileSrc";
import { levelToTier } from "../lib/imageLod";
import { useLoopTurn } from "../lib/loops";
import { ProgressiveImage } from "./ProgressiveImage";
import "./loop-face.css";

/** the video stays this long under its fade back to the still */
const FADE_MS = 300;

export interface LoopFaceProps {
  /** the card's id */
  id: string;
  file: string;
  still?: string;
  /** what it shows, for someone who can't see it */
  name: string;
  /** a page is held by its top when its card is another shape; a picture by its middle */
  from?: "top" | "middle";
  /** false while something stands over it: it rests on its still */
  active?: boolean;
  /** false: it plays only when pressed */
  auto?: boolean;
}

export function LoopFace({ id, file, still, name, from = "middle", active = true, auto = true }: LoopFaceProps) {
  const host = useRef<HTMLDivElement>(null);
  // a video this browser can't play gives its turn to another, and the still stays
  const [broken, setBroken] = useState<string | null>(null);
  const turn = useLoopTurn(host, id, { active: active && broken !== file, auto });
  // with no still, the video's own first frame stands in for one while it's near
  const want = turn.play || (!still && turn.near);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (want) return setHeld(true);
    const t = setTimeout(() => setHeld(false), FADE_MS);
    return () => clearTimeout(t);
  }, [want]);
  const src = useFileSrc(file, want || held);
  return (
    <div ref={host} className={`loop-face is-from-${from}`} data-loop={turn.play ? "playing" : "still"}>
      {still && <ProgressiveImage src={still} alt={name} fit="cover" targetWidth={levelToTier(turn.level)} enabled={turn.near} draggable={false} />}
      {(want || held) && src && <LoopVideo src={src} name={still ? undefined : name} play={turn.play} shown={turn.play || !still} onBroken={() => setBroken(file)} />}
      {broken !== file && <LoopPress {...turn} name={name} />}
    </div>
  );
}

function LoopVideo({ src, name, play, shown, onBroken }: { src: string; name?: string; play: boolean; shown: boolean; onBroken(): void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const v = video.current;
    if (!v) return;
    v.muted = true;
    v.src = src;
    return () => {
      // taking the element out leaves its decoder until it is collected; emptying it gives it back now
      v.pause();
      v.removeAttribute("src");
      v.load();
    };
  }, [src]);
  useEffect(() => {
    const v = video.current;
    if (play) void v?.play().catch(() => {});
    else v?.pause();
  }, [play, src]);
  return (
    <video
      ref={video}
      className={ready && shown ? "is-shown" : ""}
      muted
      loop
      playsInline
      disablePictureInPicture
      preload={play ? "auto" : "metadata"}
      aria-label={name}
      aria-hidden={name ? undefined : true}
      tabIndex={-1}
      onLoadedData={() => setReady(true)}
      onError={() => {
        setReady(false);
        onBroken();
      }}
    />
  );
}

/** play or pause it, for this person: there when they ask for less motion, and otherwise under the pointer or on focus */
export function LoopPress({ play, reduced, press, name }: { play: boolean; reduced: boolean; press(): void; name: string }) {
  const word = play ? "Pause" : "Play";
  return (
    <button
      type="button"
      className={`f-pill loop-press${reduced && !play ? " is-offered" : ""}`}
      aria-label={`${word} ${name}`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        press();
      }}
      data-loop-press
    >
      <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" aria-hidden>
        {play ? <path d="M2 1h2v8H2zM6 1h2v8H6z" /> : <path d="M2 1l7 4-7 4z" />}
      </svg>
      {word}
    </button>
  );
}

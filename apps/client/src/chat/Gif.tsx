/**
 * A GIF that can hold still (chat/gifs.ts says when it moves). An `<img>` can't be paused, so its first frame is drawn
 * on a canvas over it as it loads: still is that frame, with the moving one hidden under it.
 */

import { useRef } from "react";
import type { ChatFile } from "@foundation/protocol";
import { ChatImage } from "./chatFiles";
import { askKept, gifsHere, keepGif, useGif, useKept } from "./gifs";
import { bytes } from "./logic";
import { pictureBox } from "./serverLogic";
import { toast } from "../state/ui";
import "./gif.css";

/** the most the still is drawn across: more than any place it is shown by itself */
const STILL_W = 720;

export function GifImage({ src, alt, runs, fit }: { src: string; alt: string; runs: boolean; fit?: "cover" | "contain" }) {
  const still = useRef<HTMLCanvasElement>(null);
  return (
    <span
      className={`chat-gif-image${runs ? "" : " is-still"}`}
      onLoadCapture={(e) => {
        const img = e.target as HTMLImageElement;
        const c = still.current;
        if (!c || !img.naturalWidth) return;
        const k = Math.min(1, STILL_W / img.naturalWidth);
        c.width = Math.max(1, Math.round(img.naturalWidth * k));
        c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
      }}
      data-gif={runs ? "moving" : "still"}
    >
      <ChatImage src={src} alt={alt} tier="orig" fit={fit} />
      <canvas ref={still} className={fit === "contain" ? "is-contain" : undefined} aria-hidden />
    </span>
  );
}

/** in a message: a press opens it large, and in its corner, stop it and keep it; `large`: it is open, over the page */
export function GifPicture({ file, src, many, more, large, onOpen }: { file: ChatFile; src: string; many?: boolean; /** pictures behind this one, in an album */ more?: number; large?: boolean; onOpen?(): void }) {
  const box = useRef<HTMLSpanElement>(null);
  const { runs, on, toggle } = useGif(box);
  const kept = useKept(file.id);
  const size = many ? null : pictureBox(file);
  return (
    <span ref={box} className={`chat-gif${large ? " is-large" : ""}${on ? "" : " is-stopped"}`} onPointerEnter={askKept} onFocus={askKept}>
      {large ? (
        <GifImage src={src} alt={file.name} runs={runs} />
      ) : (
        <button
          type="button"
          className={`chat-picture${size ? " has-box" : ""}`}
          onClick={onOpen}
          data-tip={`${file.name} · ${bytes(file.size)}`}
          aria-label={`Open ${file.name}`}
          style={size ? { width: size.width, aspectRatio: `${size.width} / ${size.height}` } : undefined}
        >
          <GifImage src={src} alt={file.name} runs={runs} fit={many || size ? "cover" : undefined} />
          {!!more && <span className="chat-picture-more" aria-hidden>+{more}</span>}
        </button>
      )}
      <span className="chat-gif-bar">
        <button type="button" onClick={toggle} data-tip={on ? "Hold it still" : "Play"} aria-label={`${on ? "Hold still" : "Play"} ${file.name}`} data-gif-toggle>
          {on ? <IconHold /> : <IconPlay />}
          <span aria-hidden>GIF</span>
        </button>
        {gifsHere() && (
          <button
            type="button"
            onClick={() => void keepGif(file.id, !kept).catch((e: Error) => toast(e.message, "bad"))}
            data-tip={kept ? "On your GIF shelf: press to take it off" : "Keep on your GIF shelf"}
            aria-label={`Keep ${file.name} on your GIF shelf`}
            aria-pressed={kept}
            data-gif-keep
          >
            <IconKeep on={kept} />
          </button>
        )}
      </span>
    </span>
  );
}

const IconHold = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M4 2.5v7M8 2.5v7" />
  </svg>
);
export const IconPlay = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden>
    <path d="M3 1.8v8.4a.5.5 0 0 0 .77.42l6.4-4.2a.5.5 0 0 0 0-.84l-6.4-4.2A.5.5 0 0 0 3 1.8Z" />
  </svg>
);
export const IconKeep = ({ on }: { on: boolean }) => (
  <svg width="12" height="12" viewBox="0 0 16 16" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
    <path d="M4 2.5h8v11L8 10.5l-4 3Z" />
  </svg>
);

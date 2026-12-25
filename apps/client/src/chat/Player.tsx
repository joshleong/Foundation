/**
 * A clip in a message: a video as its first frame with a play mark and how long it is, a voice clip as a play button,
 * a line to seek along and the time. Starting one stops the one that was playing.
 */

import { useEffect, useRef, useState, type RefObject } from "react";
import { IconPlay } from "./Gif";
import { clockOf } from "./mediaLogic";
import "./player.css";

let playing: HTMLMediaElement | null = null;
const started = (el: HTMLMediaElement) => {
  if (playing && playing !== el) playing.pause();
  playing = el;
};

/**
 * How long it is, once its head is read. A recording made in a browser says Infinity until it is asked for its end: a
 * seek past it makes the browser find out, and then it is put back at the start.
 */
function readLength(el: HTMLMediaElement, say: (s: number) => void) {
  if (Number.isFinite(el.duration)) return say(el.duration);
  const found = () => {
    if (!Number.isFinite(el.duration)) return;
    el.removeEventListener("durationchange", found);
    el.currentTime = 0;
    say(el.duration);
  };
  el.addEventListener("durationchange", found);
  el.currentTime = 1e7;
}

/**
 * How long the clip is, and whether it can't be played. Its head may be read (or refused) before React has put it on the
 * page, and an event from then is lost, so the element is asked once it is there as well.
 */
function useClip(el: RefObject<HTMLMediaElement | null>, src?: string) {
  const [length, setLength] = useState<number | null>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    const m = el.current;
    if (!m || !src) return;
    const head = () => readLength(m, setLength);
    const refused = () => setBad(true);
    m.addEventListener("loadedmetadata", head);
    m.addEventListener("error", refused);
    if (m.error) refused();
    else if (m.readyState >= 1) head();
    return () => {
      m.removeEventListener("loadedmetadata", head);
      m.removeEventListener("error", refused);
    };
  }, [el, src]);
  return { length, bad };
}

export function VideoClip({ src, name }: { src?: string; name: string }) {
  const el = useRef<HTMLVideoElement>(null);
  const { length, bad } = useClip(el, src);
  const [on, setOn] = useState(false);
  return (
    <div className="chat-clip" data-clip={on ? "started" : "waiting"}>
      <video ref={el} src={src && `${src}#t=0.01`} controls={on} preload="metadata" playsInline onPlay={(e) => started(e.currentTarget)} aria-label={name} />
      {bad ? (
        <p className="chat-clip-bad">This browser can't play it. Download it to watch.</p>
      ) : (
        !on && (
          <button
            type="button"
            className="chat-clip-play"
            onClick={() => {
              setOn(true);
              void el.current?.play().catch(() => {});
              el.current?.focus();
            }}
            aria-label={`Play ${name}${length ? `, ${clockOf(length)}` : ""}`}
            data-clip-play
          >
            <span className="chat-clip-mark">
              <IconPlay />
            </span>
            {length !== null && <span className="chat-clip-length">{clockOf(length)}</span>}
          </button>
        )
      )}
    </div>
  );
}

export function VoiceClip({ src, name }: { src?: string; name: string }) {
  const el = useRef<HTMLAudioElement>(null);
  const { length, bad } = useClip(el, src);
  const [at, setAt] = useState(0);
  const [on, setOn] = useState(false);
  return (
    <div className="chat-voice" data-voice={on ? "playing" : "waiting"}>
      <audio
        ref={el}
        src={src}
        preload="metadata"
        onTimeUpdate={(e) => length !== null && setAt(e.currentTarget.currentTime)}
        onPlay={(e) => (started(e.currentTarget), setOn(true))}
        onPause={() => setOn(false)}
        onEnded={() => setAt(0)}
      />
      <button type="button" className="chat-voice-play" disabled={bad || !src} onClick={() => (on ? el.current?.pause() : void el.current?.play().catch(() => {}))} aria-label={`${on ? "Pause" : "Play"} ${name}`} data-voice-play>
        {on ? (
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
            <path d="M4 2.5v7M8 2.5v7" />
          </svg>
        ) : (
          <IconPlay />
        )}
      </button>
      {bad ? (
        <span className="chat-clip-bad">This browser can't play it. Download it to listen.</span>
      ) : (
        <>
          <input
            type="range"
            min={0}
            max={length ?? 1}
            step={0.1}
            value={Math.min(at, length ?? 1)}
            disabled={length === null}
            onChange={(e) => {
              if (el.current) el.current.currentTime = Number(e.target.value);
              setAt(Number(e.target.value));
            }}
            aria-label={`Where in ${name}`}
            aria-valuetext={`${clockOf(at)} of ${clockOf(length ?? 0)}`}
          />
          <span className="chat-voice-time">{length === null ? "–:––" : on || at > 0 ? `${clockOf(at)} / ${clockOf(length)}` : clockOf(length)}</span>
        </>
      )}
    </div>
  );
}

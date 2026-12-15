/**
 * What a picked note can have done to it (2026-12-13, Josh: "the ability to move the 3D draw around as it might not
 * be on the right depth, and also the ability to add a text/audio note to it"): a bar beside the note on the part.
 *
 *   ⇡ Closer · ⇣ Farther · ⤓ Onto the part · T Words · 🎙 Voice · ⌫ Rub out · ✕
 *
 * A drag on the note moves it across the screen at its depth (CadPreview.tsx). Words are typed in the bar. A voice clip
 * is recorded here: the microphone opens only on the press of Record (notes/recorder.ts, as a voice note on the grid
 * is), the clip is played back before it is kept, and kept it is an archived upload that the note names.
 *
 * `CadVoice` plays a note's clip where its words are pinned, for anyone who can see the grid.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CadNote, CadVoice } from "@foundation/protocol";
import { browserEnv, clock, noteFileName, NoteRecording, type RecSnapshot } from "../notes/recorder";
import { VoicePlayer } from "../notes/NoteCards";
import { activeBoard } from "../sync/board";
import { uploadFile } from "../lib/api";
import { useFileSrc } from "../lib/fileSrc";
import { toast } from "../state/ui";

export interface NoteActs {
  closer(): void;
  farther(): void;
  onto(): void;
  words(text: string): void;
  voice(v: CadVoice | null): void;
  drop(): void;
  done(): void;
}

export function CadNoteBar({ note, acts }: { note: CadNote; acts: NoteActs }) {
  const [open, setOpen] = useState<"words" | "voice" | null>(null);
  return (
    <div className="cad-note-bar cad-over" role="toolbar" aria-label="The note picked" data-cad-note-bar={note.id} onPointerDown={(e) => e.stopPropagation()}>
      <div className="cad-note-tools">
        <Tool tip="Closer: toward you" act="closer" onClick={acts.closer}>
          <path d="M8 13V3.5M4.5 7 8 3.5 11.5 7M3 13.5h10" />
        </Tool>
        <Tool tip="Farther: away from you" act="farther" onClick={acts.farther}>
          <path d="M8 2.5V12M4.5 8.5 8 12l3.5-3.5M3 2.5h10" />
        </Tool>
        <Tool tip="Onto the part: lay it on the surface under it" act="onto" onClick={acts.onto}>
          <path d="M2.5 11.5 8 14l5.5-2.5M2.5 11.5 8 9l5.5 2.5M8 2v5M6 5l2 2 2-2" />
        </Tool>
        <span className="cad-note-sep" aria-hidden />
        <Tool tip={note.text ? "Change the words" : "Add words"} act="words" on={open === "words" || !!note.text} onClick={() => setOpen(open === "words" ? null : "words")}>
          <path d="M3.2 4.6V3.2h9.6v1.4M8 3.2v9.6M6.2 12.8h3.6" />
        </Tool>
        <Tool tip={note.voice ? `Voice: ${clock(note.voice.ms)}` : "Add a voice note"} act="voice" on={open === "voice" || !!note.voice} onClick={() => setOpen(open === "voice" ? null : "voice")}>
          <path d="M8 2.2a2 2 0 0 1 2 2v3.6a2 2 0 0 1-4 0V4.2a2 2 0 0 1 2-2zM4.2 7.6a3.8 3.8 0 0 0 7.6 0M8 11.4v2.4" />
        </Tool>
        <span className="cad-note-sep" aria-hidden />
        <Tool tip="Rub it out" act="drop" onClick={acts.drop}>
          <path d="M6.1 13.1 2.6 9.6a1 1 0 0 1 0-1.4l5.2-5.2a1 1 0 0 1 1.4 0l3.7 3.7a1 1 0 0 1 0 1.4l-5 5zM5.2 5.7l5.1 5.1M6.1 13.1h7.3" />
        </Tool>
        <Tool tip="Done (Esc)" act="done" onClick={acts.done}>
          <path d="M4 4l8 8M12 4l-8 8" />
        </Tool>
      </div>
      {open === "words" && <WordsField note={note} onKeep={(t) => (acts.words(t), setOpen(null))} />}
      {open === "voice" && <VoiceRecorder note={note} onKeep={(v) => (acts.voice(v), setOpen(null))} />}
    </div>
  );
}

function Tool({ tip, act, on, onClick, children }: { tip: string; act: string; on?: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button type="button" aria-label={tip} aria-pressed={on} data-tip={tip} data-cad-note-act={act} onClick={onClick}>
      <svg viewBox="0 0 16 16" aria-hidden>
        {children}
      </svg>
    </button>
  );
}

function WordsField({ note, onKeep }: { note: CadNote; onKeep(text: string): void }) {
  const [text, setText] = useState(note.text ?? "");
  return (
    <form
      className="cad-note-words"
      onSubmit={(e) => {
        e.preventDefault();
        onKeep(text.trim());
      }}
    >
      <input
        autoFocus
        value={text}
        maxLength={280}
        placeholder={note.kind === "text" ? "Its words" : "What this is about"}
        aria-label="The note's words"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") onKeep(note.text ?? "");
        }}
      />
      <button type="submit" className="f-pill">
        Keep
      </button>
    </form>
  );
}

/** record a voice clip for the note: the microphone opens only on Record; nothing is kept until Keep */
function VoiceRecorder({ note, onKeep }: { note: CadNote; onKeep(v: CadVoice | null): void }) {
  // made when it shows, and closed when it goes (the microphone with it): a fresh one each time it is shown
  const [rec, setRec] = useState<NoteRecording | null>(null);
  const [snap, setSnap] = useState<RecSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const r = new NoteRecording(browserEnv(), "audio");
    setRec(r);
    setSnap(r.snap);
    const off = r.subscribe(setSnap);
    return () => {
      off();
      r.close();
    };
  }, []);
  const clipNow = snap?.clip ?? null;
  const url = useMemo(() => (clipNow ? URL.createObjectURL(clipNow.blob) : null), [clipNow]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const keep = async () => {
    const clip = snap?.clip;
    const sync = activeBoard();
    if (!clip || !sync) return;
    setBusy(true);
    try {
      const name = noteFileName("audio", sync.user.name || "Someone", Date.now(), clip.mime);
      const up = await uploadFile(new File([clip.blob], name, { type: clip.mime }), sync.boardId);
      onKeep({ fileId: up.id, ms: Math.round(clip.ms), mime: up.mime || clip.mime, ...(clip.peaks ? { peaks: clip.peaks } : {}) });
    } catch (e) {
      toast(`The voice note didn't upload: ${(e as Error).message}. Press Keep to try again.`, "bad");
    } finally {
      setBusy(false);
    }
  };

  if (!rec || !snap) return null;
  const s = snap.state;
  return (
    <div className="cad-note-voice" data-cad-voice={s}>
      {s === "recording" ? (
        <>
          <button type="button" className="f-pill cad-rec is-on" onClick={() => rec.stop()} data-cad-voice-act="stop">
            <i aria-hidden /> Stop
          </button>
          <span className="cad-rec-meter" style={{ ["--level" as string]: String(snap.level) }} aria-hidden />
          <span className="cad-rec-time">{clock(snap.elapsed)}</span>
        </>
      ) : s === "review" && url && snap.clip ? (
        <>
          <VoicePlayer src={url} peaks={snap.clip.peaks} ms={snap.clip.ms} compact />
          <button type="button" className="f-pill is-primary" disabled={busy} onClick={() => void keep()} data-cad-voice-act="keep">
            {busy ? "Keeping…" : "Keep"}
          </button>
          <button type="button" className="f-pill" disabled={busy} onClick={() => void rec.record()} data-cad-voice-act="again">
            Again
          </button>
        </>
      ) : (
        <>
          <button type="button" className="f-pill cad-rec" disabled={s === "asking" || s === "ready"} onClick={() => void rec.record()} data-cad-voice-act="record">
            <i aria-hidden /> {s === "asking" ? "Asking for the microphone…" : "Record"}
          </button>
          {note.voice && (
            <button type="button" className="f-pill" onClick={() => onKeep(null)} data-cad-voice-act="remove">
              Take the voice off
            </button>
          )}
          {snap.failure && <span className="cad-rec-fail">{snap.failure.text}</span>}
        </>
      )}
    </div>
  );
}

/** a note's voice clip, played where its words are pinned */
export function CadVoicePlay({ voice }: { voice: CadVoice }) {
  const [asked, setAsked] = useState(false);
  const src = useFileSrc(`/files/${voice.fileId}`, asked);
  const audio = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (asked && src && audio.current && !on) void audio.current.play().then(() => setOn(true), () => setOn(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  const press = () => {
    if (!asked) return setAsked(true);
    const a = audio.current;
    if (!a) return;
    if (a.paused) void a.play().then(() => setOn(true));
    else (a.pause(), setOn(false));
  };
  return (
    <span className="cad-voice">
      <button type="button" className={`cad-voice-play${on ? " is-on" : ""}`} aria-label={on ? "Pause the voice note" : "Play the voice note"} data-tip={on ? "Pause" : `Play · ${clock(voice.ms)}`} onClick={press} data-cad-voice-play>
        <svg viewBox="0 0 16 16" aria-hidden>
          {on ? <path d="M5 3.5v9M11 3.5v9" /> : <path d="M5 3.2v9.6L12.5 8z" />}
        </svg>
      </button>
      <span className="cad-voice-time">{clock(voice.ms)}</span>
      {asked && src && <audio ref={audio} src={src} preload="auto" onEnded={() => setOn(false)} />}
    </span>
  );
}

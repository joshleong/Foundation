/**
 * A recording or a meeting, while it runs: what it is doing, how to end it, and what is written during it.
 *
 * The same pieces are drawn in three places, all reading one session (session.ts): the clipboard's
 * pinned deck, the pill in Foundation's window when the clipboard is closed, and the strip over the
 * desktop. Every phase has a way out: the picker, the area, the countdown, the recording itself.
 */
import { useEffect, useRef, useState } from "react";
import { MOMENT_TAGS, VOICES, clock, type MomentTag } from "./clip";
import { ActionGlyph, DecisionGlyph, MeetingGlyph, NoteGlyph, PauseGlyph, QuestionGlyph, SoundGlyph, VideoGlyph, WordsGlyph } from "./glyphs";
import { command, type LiveTake } from "./session";
import { CloseGlyph, MicGlyph, PlayGlyph, RestartGlyph, SendGlyph, StopGlyph, TrashGlyph } from "../shell/glyphs";

export const TAG: Record<MomentTag, { name: string; glyph: React.ReactNode }> = {
  note: { name: "Note", glyph: <NoteGlyph size={14} /> },
  action: { name: "Action", glyph: <ActionGlyph size={14} /> },
  decision: { name: "Decision", glyph: <DecisionGlyph size={14} /> },
  question: { name: "Question", glyph: <QuestionGlyph size={14} /> },
};

/** a press that can't be taken back asks once more, in its own place, then forgets it was asked */
export function SureButton({ label, sure, glyph, className = "cb-round", onSure }: { label: string; /** the question, or what finds out whether there is one to ask */ sure: string | (() => Promise<string | null>); glyph: React.ReactNode; className?: string; onSure: () => void }) {
  const [asked, setAsked] = useState<string | null>(null);
  useEffect(() => {
    if (!asked) return;
    const t = window.setTimeout(() => setAsked(null), 4000);
    return () => window.clearTimeout(t);
  }, [asked]);
  const ask = async () => setAsked(typeof sure === "string" ? sure : await sure());
  return (
    <button type="button" className={`${className}${asked ? " is-asking" : ""}`} aria-label={asked ?? label} data-tip={asked ? undefined : label} onBlur={() => setAsked(null)} onClick={() => (asked ? onSure() : void ask())}>
      {glyph}
      {asked && <span>{asked}</span>}
    </button>
  );
}

function Level({ value, glyph, name }: { value: number; glyph: React.ReactNode; name: string }) {
  return (
    <span className="cb-level" role="img" aria-label={`${name}: ${value > 0.04 ? "heard" : "quiet"}`} data-tip={name}>
      {glyph}
      <i>
        <b style={{ transform: `scaleX(${Math.max(0.03, Math.min(1, value))})` }} />
      </i>
    </span>
  );
}

const DOING: Record<LiveTake["phase"], string> = { choosing: "Choose what to share", area: "Pull the area to record", counting: "Starting", recording: "Recording", paused: "Paused", saving: "Saving" };

/** the pinned deck while something runs */
export function LiveControls({ live, native = false }: { live: LiveTake; /** in the desktop app, where the browser under it adds a bar of its own */ native?: boolean }) {
  const { phase } = live;
  const going = phase === "recording" || phase === "paused";
  const meeting = live.kind === "audio";
  return (
    <section className="cb-live" aria-label={meeting ? "Meeting" : "Recording"} data-live={phase}>
      <div className="cb-live-now">
        <span className="cb-live-mark" data-phase={phase}>
          {phase === "counting" ? <b className="cb-count">{live.count}</b> : meeting ? <MeetingGlyph size={20} /> : <VideoGlyph size={20} />}
        </span>
        <span className="cb-live-words" role="status">
          <b>{phase === "recording" && meeting ? "Listening" : DOING[phase]}</b>
          {going ? (
            <time>{clock(live.ms)}</time>
          ) : (
            <span>
              {phase === "choosing"
                ? meeting
                  ? "Share your screen with its sound to hear the others. No picture is kept."
                  : "Pick a screen, a window or a tab. Nothing is recorded yet."
                : phase === "area"
                  ? "On the picture of what you shared."
                  : phase === "counting"
                    ? "Nothing is recorded yet."
                    : ""}
            </span>
          )}
        </span>
        {going && (
          <span className="cb-levels">
            {live.mic && <Level value={live.me} glyph={<MicGlyph size={14} />} name="Your microphone" />}
            {live.sound && <Level value={live.others} glyph={<SoundGlyph size={14} />} name="The computer's sound" />}
          </span>
        )}
      </div>
      {phase !== "saving" && (
        <div className="cb-live-acts">
          {going ? (
            <>
              <button type="button" className="cb-stop" onClick={() => command({ do: "stop" })}>
                <StopGlyph />
                <span>{meeting ? "End and keep" : "Stop and keep"}</span>
              </button>
              <button type="button" className="cb-round" aria-label={phase === "paused" ? "Resume" : "Pause"} data-tip={phase === "paused" ? "Resume" : "Pause"} onClick={() => command({ do: "pause" })}>
                {phase === "paused" ? <PlayGlyph /> : <PauseGlyph />}
              </button>
              <SureButton label="Start again" sure="Start again?" glyph={<RestartGlyph />} onSure={() => command({ do: "restart" })} />
              <SureButton label="Throw it away" sure="Throw it away?" glyph={<TrashGlyph />} onSure={() => command({ do: "discard" })} />
            </>
          ) : (
            <>
              {phase === "counting" && (
                <button type="button" className="cb-act" onClick={() => command({ do: "skip" })}>
                  <PlayGlyph />
                  <span>Start now</span>
                </button>
              )}
              <button type="button" className="cb-act" onClick={() => command({ do: "discard" })}>
                <CloseGlyph />
                <span>Cancel</span>
              </button>
            </>
          )}
        </div>
      )}
      {native && phase === "choosing" && <p className="cb-quiet">The window that asks calls Foundation by its address, {location.host}: it is this app on this computer, not a web page.</p>}
      {live.said && <p className="cb-said">{live.said}</p>}
      {going && live.unwritten && (live.mic || live.sound) && <p className="cb-quiet">Nothing is being written down: Whisper isn't installed here. The sound is kept and can be written down later.</p>}
      {native && going && (!meeting || live.sound) && <p className="cb-quiet">“{location.host} is sharing” at the foot of your screen is Foundation on this computer. You can hide that bar. Its Stop sharing ends this {meeting ? "meeting" : "recording"} and keeps it.</p>}
    </section>
  );
}

/** a note with its place in the recording: the place is where the first letter was typed, not where Enter was pressed */
export function MomentForm({ now, onAdd, placeholder = "Note this moment", tags = true }: { now: () => number; onAdd: (text: string, tag: MomentTag, at: number) => void; placeholder?: string; tags?: boolean }) {
  const [text, setText] = useState("");
  const [tag, setTag] = useState<MomentTag>("note");
  const at = useRef(0);
  const add = () => {
    if (!text.trim()) return;
    onAdd(text, tag, at.current);
    setText("");
    setTag("note");
  };
  return (
    <form
      className="cb-moment-form"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      {tags && (
        <div className="cb-tags" role="radiogroup" aria-label="What it is">
          {MOMENT_TAGS.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={tag === t} className={tag === t ? "is-on" : ""} onClick={() => setTag(t)}>
              {TAG[t].glyph}
              <span>{TAG[t].name}</span>
            </button>
          ))}
        </div>
      )}
      <div className="cb-field">
        <input
          value={text}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(e) => {
            if (!text) at.current = now();
            setText(e.target.value);
          }}
          onKeyDown={(e) => e.stopPropagation()}
        />
        <button type="submit" className="cb-round" aria-label="Add the note" disabled={!text.trim()}>
          <SendGlyph />
        </button>
      </div>
    </form>
  );
}

/** under the deck while it runs: what the person writes, and what is being said */
export function LiveNotes({ live }: { live: LiveTake }) {
  const foot = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // in braces: a browser that answers a scroll with a promise would hand React that promise as a cleanup
    void foot.current?.scrollIntoView({ block: "nearest" });
  }, [live.lines.length]);
  const now = useRef(live.ms);
  now.current = live.ms;
  return (
    <div className="cb-notes">
      <section className="cb-card" aria-label="Notes">
        <h3>
          <NoteGlyph />
          <span>Notes</span>
        </h3>
        <textarea className="cb-paper" value={live.note} placeholder={live.kind === "audio" ? "What this meeting is about, and what you want to keep" : "What this recording is about"} aria-label="Notes" rows={4} onChange={(e) => command({ do: "note", note: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
        <MomentForm now={() => now.current} onAdd={(text, tag, at) => command({ do: "mark", text, tag, at })} />
        {live.moments.length > 0 && (
          <ul className="cb-moments">
            {[...live.moments].reverse().map((m) => (
              <li key={m.id} data-tag={m.tag}>
                <span className="cb-moment-tag" data-tip={TAG[m.tag].name}>
                  {TAG[m.tag].glyph}
                </span>
                <time>{clock(m.at)}</time>
                <span>{m.text}</span>
                <button type="button" className="cb-x" aria-label={`Remove “${m.text}”`} onClick={() => command({ do: "unmark", id: m.id })}>
                  <CloseGlyph size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {live.engine && (
        <section className="cb-card" aria-label="Transcript">
          <h3>
            <WordsGlyph />
            <span>Transcript</span>
          </h3>
          {live.lines.length ? (
            <ol className="cb-lines is-live">
              {live.lines.map((l, i) => (
                <li key={`${l.at}-${i}`} ref={i === live.lines.length - 1 ? foot : undefined} data-who={l.who}>
                  <time>{clock(l.at)}</time>
                  <b>{VOICES[l.who]}</b>
                  <span>{l.text}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="cb-quiet">Each phrase shows here a moment after it is said.</p>
          )}
          {live.missed > 0 && <p className="cb-said">{live.missed === 1 ? "1 phrase couldn't be written down." : `${live.missed} phrases couldn't be written down.`}</p>}
        </section>
      )}
    </div>
  );
}

/** one line of controls: the pill in Foundation's window, and the strip over the desktop */
export function LiveStrip({ live, note = false, children }: { live: LiveTake; note?: boolean; children?: React.ReactNode }) {
  const { phase } = live;
  const going = phase === "recording" || phase === "paused";
  const now = useRef(live.ms);
  now.current = live.ms;
  return (
    <div className="cb-strip" role="group" aria-label={live.kind === "audio" ? "Meeting" : "Recording"} data-live={phase} data-tauri-drag-region>
      <i className={`cb-dot is-${phase}`} aria-hidden />
      <span className="cb-strip-now" role="status" data-tauri-drag-region>
        {phase === "counting" ? `Starting in ${live.count}` : going ? <time>{clock(live.ms)}</time> : DOING[phase]}
      </span>
      {going && note && <MomentForm now={() => now.current} tags={false} onAdd={(text, tag, at) => command({ do: "mark", text, tag, at })} />}
      {going && (
        <>
          <button type="button" className="cb-round" aria-label={phase === "paused" ? "Resume" : "Pause"} data-tip={phase === "paused" ? "Resume" : "Pause"} onClick={() => command({ do: "pause" })}>
            {phase === "paused" ? <PlayGlyph /> : <PauseGlyph />}
          </button>
          <button type="button" className="cb-stop" onClick={() => command({ do: "stop" })}>
            <StopGlyph />
            <span>{live.kind === "audio" ? "End" : "Stop"}</span>
          </button>
        </>
      )}
      {phase !== "saving" && (going ? <SureButton label="Throw it away" sure="Throw it away?" glyph={<TrashGlyph />} onSure={() => command({ do: "discard" })} /> : (
        <button type="button" className="cb-round" aria-label="Cancel" data-tip="Cancel" onClick={() => command({ do: "discard" })}>
          <CloseGlyph />
        </button>
      ))}
      {children}
    </div>
  );
}

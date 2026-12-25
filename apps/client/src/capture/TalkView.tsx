/**
 * A recording or a meeting, opened: play it, find a place in it, write on it, keep it on a grid.
 *
 * The player stays put while the rest moves under it. Every note and every line that was said is a
 * way into the recording: press its time and it plays from there.
 */
import { useEffect, useRef, useState } from "react";
import { VOICES, clipTitle, clock, dayTime, type Clip, type Line } from "./clip";
import { BackGlyph, CaptureGlyph, DownloadGlyph, NoteGlyph, ToGridGlyph, WordsGlyph } from "./glyphs";
import { leaveGrid, listGrids, newRequest, putOnGrid, useSyncState, writeToGrid, type Grid } from "./gridSync";
import { MomentForm, SureButton, TAG } from "./LiveTake";
import { useFinishing } from "./session";
import { findEngines, transcribeKept, type Engine } from "./speech";
import { patchClip, removeClips, usePartUrl, partOf } from "./store";
import { keepPicture, salt } from "./take";
import { CloseGlyph, TickGlyph, TrashGlyph } from "../shell/glyphs";

const SPEEDS = [1, 1.25, 1.5, 2];

/** words kept a moment after the last key, and at once on the way out */
function useKept(value: string, keep: (v: string) => void): [string, (v: string) => void] {
  const [text, setText] = useState(value);
  const at = useRef({ text, kept: value, keep, timer: 0 });
  at.current.keep = keep;
  const flush = () => {
    const a = at.current;
    window.clearTimeout(a.timer);
    if (a.text === a.kept) return;
    a.kept = a.text;
    a.keep(a.text);
  };
  useEffect(() => flush, []); // eslint-disable-line react-hooks/exhaustive-deps
  return [
    text,
    (v) => {
      setText(v);
      at.current.text = v;
      window.clearTimeout(at.current.timer);
      at.current.timer = window.setTimeout(flush, 500);
    },
  ];
}

function OnGridCard({ clip }: { clip: Clip }) {
  const state = useSyncState(clip.id);
  const [grids, setGrids] = useState<Grid[] | null>(null);
  const [grid, setGrid] = useState("");
  const [section, setSection] = useState("Meetings and recordings");
  // the notes are the person's own; what others said goes to a shared grid only when they say so
  const [transcript, setTranscript] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const request = useRef(newRequest());
  const on = clip.grid;
  useEffect(() => {
    if (on) return;
    let gone = false;
    listGrids().then(
      (g) => {
        if (gone) return;
        setGrids(g);
        const last = localStorage.getItem("foundation.record.grid");
        setGrid(g.find((x) => x.id === last)?.id ?? g[0]?.id ?? "");
      },
      () => !gone && setSaid("Your grids couldn't be read. Sign in to Foundation, then try again."),
    );
    return () => void (gone = true);
  }, [!on]); // eslint-disable-line react-hooks/exhaustive-deps

  const put = async () => {
    const to = grids?.find((g) => g.id === grid);
    if (!to) return;
    setBusy(true);
    setSaid(null);
    try {
      await putOnGrid(clip, { grid: to, section, transcript }, request.current);
      localStorage.setItem("foundation.record.grid", to.id);
      request.current = newRequest();
    } catch (e) {
      setSaid(`It isn't on the grid: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="cb-card" aria-label="On a grid" data-on-grid={on ? (state ?? "kept") : "no"}>
      <h3>
        <ToGridGlyph />
        <span>{on ? on.boardName : "Keep on a grid"}</span>
        {on && !state && (
          <em>
            <TickGlyph size={14} />
            In step
          </em>
        )}
        {state === "writing" && <em>Writing…</em>}
      </h3>
      {!on ? (
        <>
          <p className="cb-quiet">As a note there. What you change here is written to it.</p>
          <div className="cb-grid-pick">
            <select aria-label="Grid" value={grid} onChange={(e) => setGrid(e.target.value)} disabled={!grids?.length}>
              {!grids && <option value="">Looking for your grids…</option>}
              {grids?.length === 0 && <option value="">No grid you can write to</option>}
              {grids?.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <input aria-label="Section" value={section} placeholder="Section" onChange={(e) => setSection(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          </div>
          <div className="cb-row">
            <label className="cb-keep">
              <input type="checkbox" checked={transcript} onChange={(e) => setTranscript(e.target.checked)} />
              <span>With the transcript</span>
            </label>
            <button type="button" className="cb-act is-main" disabled={!grid || busy} onClick={() => void put()}>
              <ToGridGlyph />
              <span>{busy ? "Putting it there…" : "Put it there"}</span>
            </button>
          </div>
        </>
      ) : state === "changed" ? (
        <>
          <p className="cb-said">Someone changed the note on the grid, so nothing was written over it.</p>
          <div className="cb-row">
            <button type="button" className="cb-act" onClick={() => void leaveGrid(clip.id)}>
              Leave theirs
            </button>
            <button type="button" className="cb-act" onClick={() => void writeToGrid(clip.id, true)}>
              Write mine over it
            </button>
          </div>
        </>
      ) : state === "gone" || state === "failed" ? (
        <>
          <p className="cb-said">{state === "gone" ? "The note isn't on the grid any more." : "The note couldn't be written just now."}</p>
          <div className="cb-row">
            <button type="button" className="cb-act" onClick={() => void leaveGrid(clip.id)}>
              Stop following it
            </button>
            {state === "failed" && (
              <button type="button" className="cb-act" onClick={() => void writeToGrid(clip.id)}>
                Try again
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="cb-row">
          <p className="cb-quiet">{on.section ? `A note in ${on.section}.` : "A note there."} What you change here is written to it.</p>
          <button type="button" className="cb-act" onClick={() => void leaveGrid(clip.id)}>
            Stop following it
          </button>
        </div>
      )}
      {said && <p className="cb-said" role="alert">{said}</p>}
    </section>
  );
}

export function TalkView({ clip, onBack, onSaid }: { clip: Clip; onBack: () => void; onSaid: (text: string) => void }) {
  const meeting = clip.kind === "audio";
  const url = usePartUrl(meeting && !clip.voice ? null : clip.id, meeting ? "voice" : "video");
  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [at, setAt] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [kept, setKept] = useState(false);
  const [title, setTitle] = useKept(clip.title ?? "", (t) => void patchClip(clip.id, { title: t }));
  const [note, setNote] = useKept(clip.note, (n) => void patchClip(clip.id, { note: n }));
  const [engines, setEngines] = useState<Engine[]>([]);
  const [hearing, setHearing] = useState<AbortController | null>(null);
  const finishing = useFinishing().has(clip.id);
  const moments = [...(clip.moments ?? [])].sort((a, b) => a.at - b.at);
  const lines = clip.lines ?? [];
  const length = clip.ms ?? 0;
  const whisper = engines.find((e): e is "companion" | "server" => e !== "browser");

  useEffect(() => void findEngines().then(setEngines), []);
  useEffect(() => () => hearing?.abort(), [hearing]);
  useEffect(() => {
    if (player.current) player.current.playbackRate = speed;
  }, [speed, url]);

  const seek = (ms: number) => {
    const p = player.current;
    if (!p) return;
    p.currentTime = ms / 1000;
    void p.play().catch(() => {});
  };
  const still = async () => {
    const v = player.current;
    if (!v?.videoWidth) return;
    const whole = { x: 0, y: 0, w: v.videoWidth, h: v.videoHeight };
    await keepPicture({ id: Date.now(), kind: "image", width: whole.w, height: whole.h, x: 0, y: 0, scale: 1, windows: [], front: { ...whole, title: `${clipTitle(clip)}, ${clock(v.currentTime * 1000)}`, app: "" } }, v, { mode: "screen", rect: whole });
    setKept(true);
    window.setTimeout(() => setKept(false), 2400);
  };
  const writeDown = async () => {
    const sound = await partOf(clip.id, meeting ? "voice" : "video");
    if (!sound || !whisper) return;
    const ctrl = new AbortController();
    setHearing(ctrl);
    const heard: Line[] = [];
    let missed = 0;
    try {
      await transcribeKept(whisper, sound, { onLine: (l) => void heard.push(l), onMissed: () => void missed++ }, ctrl.signal);
      // what was written down before stays until there is something better
      if (heard.length) await patchClip(clip.id, { lines: heard, missed });
      else onSaid(missed ? "The transcriber didn't answer. Try again in a moment." : "Nobody was heard in it.");
    } catch {
      if (!ctrl.signal.aborted) onSaid("There was no sound in it to write down.");
    } finally {
      setHearing(null);
    }
  };
  /** the line being said now */
  const current = lines.reduce((found, l, i) => (l.at <= at * 1000 + 50 ? i : found), -1);

  return (
    <div className="cb-talk" data-talk={clip.id} data-talk-kind={clip.kind}>
      <div className="ce-head">
        <button type="button" className="cb-round" onClick={onBack} aria-label="Back to the clipboard" data-tip="Back to the clipboard">
          <BackGlyph />
        </button>
        <span className="ce-name">
          <input className="cb-title" value={title} placeholder={clipTitle({ ...clip, title: undefined })} aria-label="Title" onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          <i>
            {dayTime(clip.at)} · {clock(length)}
            {!meeting && ` · ${clip.width} × ${clip.height}`}
          </i>
        </span>
        {url && (
          <a className="cb-round" href={url} download={clip.name} aria-label={meeting ? "Download the sound" : "Download the video"} data-tip={meeting ? "Download the sound" : "Download the video"}>
            <DownloadGlyph />
          </a>
        )}
        <SureButton label={meeting ? "Remove the meeting" : "Take it off the clipboard"} sure="Remove it?" glyph={<TrashGlyph />} onSure={() => (onBack(), void removeClips([clip.id]))} />
      </div>
      {url ? (
        <div className="cb-player">
          {meeting ? <audio ref={player} src={url} controls onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} /> : <video ref={player} className="ce-video" src={url} controls playsInline onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} />}
          {moments.length > 0 && length > 0 && (
            <div className="cb-ticks" aria-hidden>
              {moments.map((m) => (
                <button key={m.id} type="button" tabIndex={-1} data-tag={m.tag} style={{ left: `${Math.min(100, (m.at / length) * 100)}%` }} data-tip={`${clock(m.at)} ${m.text}`} onClick={() => seek(m.at)} />
              ))}
            </div>
          )}
          <div className="cb-row">
            <div className="cap-seg" role="radiogroup" aria-label="Speed">
              {SPEEDS.map((s) => (
                <button key={s} type="button" role="radio" aria-checked={speed === s} className={speed === s ? "is-on" : ""} onClick={() => setSpeed(s)}>
                  {s}×
                </button>
              ))}
            </div>
            {!meeting && (
              <button type="button" className="cb-act" onClick={() => void still()}>
                {kept ? <TickGlyph size={16} /> : <CaptureGlyph />}
                {/* not role="status": inside a button that would take its name away */}
                <span aria-live="polite">{kept ? "In Captures" : "Keep this frame"}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        meeting && !clip.voice && <p className="cb-quiet">The sound of this meeting was not kept.</p>
      )}
      <div className="cb-talk-rest">
        <section className="cb-card" aria-label="Notes">
          <h3>
            <NoteGlyph />
            <span>Notes</span>
          </h3>
          <textarea className="cb-paper" value={note} rows={4} placeholder="What to keep from it" aria-label="Notes" onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          <MomentForm
            now={() => Math.round((player.current?.currentTime ?? 0) * 1000)}
            placeholder={`Note at ${clock(at * 1000)}`}
            onAdd={(text, tag, when) => void patchClip(clip.id, (c) => ({ moments: [...(c.moments ?? []), { id: salt(), at: when, text: text.trim(), tag }] }))}
          />
          {moments.length > 0 && (
            <ul className="cb-moments">
              {moments.map((m) => (
                <li key={m.id} data-tag={m.tag}>
                  <span className="cb-moment-tag" data-tip={TAG[m.tag].name}>
                    {TAG[m.tag].glyph}
                  </span>
                  <button type="button" className="cb-at" disabled={!url} onClick={() => seek(m.at)} aria-label={`Play from ${clock(m.at)}`}>
                    {clock(m.at)}
                  </button>
                  <span>{m.text}</span>
                  <button type="button" className="cb-x" aria-label={`Remove “${m.text}”`} onClick={() => void patchClip(clip.id, (c) => ({ moments: (c.moments ?? []).filter((x) => x.id !== m.id) }))}>
                    <CloseGlyph size={12} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <OnGridCard clip={clip} />
        <section className="cb-card" aria-label="Transcript">
          <h3>
            <WordsGlyph />
            <span>Transcript</span>
            {(finishing || hearing) && <em role="status">Writing it down…</em>}
          </h3>
          {lines.length > 0 && (
            <ol className="cb-lines">
              {lines.map((l, i) => (
                <li key={`${l.at}-${i}`} data-who={l.who} className={i === current && at > 0 ? "is-now" : ""}>
                  <button type="button" className="cb-at" disabled={!url} onClick={() => seek(l.at)} aria-label={`Play from ${clock(l.at)}`}>
                    {clock(l.at)}
                  </button>
                  {VOICES[l.who] && <b>{VOICES[l.who]}</b>}
                  <span>{l.text}</span>
                </li>
              ))}
            </ol>
          )}
          {!!clip.missed && <p className="cb-said">{clip.missed === 1 ? "1 phrase couldn't be written down." : `${clip.missed} phrases couldn't be written down.`}</p>}
          {!lines.length && !finishing && !hearing && <p className="cb-quiet">{!url ? "Nothing was written down." : whisper ? "Nothing is written down yet." : "Nothing is written down. Once Whisper is installed on Foundation's server, it can be written down from the sound."}</p>}
          {hearing ? (
            <button type="button" className="cb-act" onClick={() => hearing.abort()}>
              <CloseGlyph />
              <span>Stop</span>
            </button>
          ) : (
            url && whisper && !finishing && (!lines.length || !!clip.missed) && (
              <button type="button" className="cb-act" onClick={() => void writeDown()}>
                <WordsGlyph />
                <span>{lines.length ? "Write it down again" : "Write it down"}</span>
              </button>
            )
          )}
        </section>
      </div>
    </div>
  );
}

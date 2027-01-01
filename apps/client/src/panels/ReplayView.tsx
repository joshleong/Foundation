/**
 * Replay and the clock (ChatForm R1, docs/chatform.md §1 "Replay is a clock").
 *
 *  - SessionReplay({ sessionId }): a recorded session in the Huddles tab. One transport (play/pause, a scrub
 *    bar marked with each line said, each recording span, each burst of grid changes and each chat message,
 *    1× 1.5× 2×; Space, ← → 5 s, J K L), every recording as a tile kept in sync with the transport's clock
 *    (each <video> seeks to t − its offset; a person with no recording at t is their portrait, pulsing while
 *    their line is said), a shared screen large, agents' avatars talking while their lines are said (and,
 *    when asked, read aloud by a local voice), the transcript following and clickable, and the grid as it
 *    was: each take's section drawn read-only at the transport's time.
 *  - ReplayBody: the clock card on a grid (`panel: "replay"`). Its transport off "now" rewinds the section
 *    it sits in, for this viewer only: SectionRewind draws the section as it was over the live one (whose
 *    cards hide), with a banner on its top edge (Viewing 2:14 into Tuesday's huddle · Back to now) and a
 *    small stage of the recordings. Nothing is written to the board; Esc or Back to now returns.
 *
 * Audio: each person's recording is their own camera and their own mic (lib/huddle.ts records the local
 * stream only), so every tile's sound on is the room once, never doubled. The sound switch mutes them all.
 */

import { Loading } from "../components/Loading";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import * as Y from "yjs";
import { boardMaps, chartOf, loopFileFrom, readTracks, decodeTake, noteTextOf, tableCellsOf, TakePlayer, type HuddleLine, type ObjectDoc, type ReplayTimeline, type ReplayMedia, type Mood } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { vectorArtFrom, vectorNodesOf } from "@foundation/protocol";
import { VectorFace } from "../vector/VectorFace";
import { api, ApiError, fetchFile } from "../lib/api";
import { useFileSrc } from "../lib/fileSrc";
import { meetingAudio } from "../lib/meetingAudio";
import { HuddleWork } from "./HuddleWork";
import { ChartFace } from "./ChartView";
import { spokenRows } from "../lib/spokenRows";
import { playSharedVoice, useSharedVoice, type SharedVoice } from "../lib/sharedVoice";
import { savedLineOffset, type savedVoice } from "../timeline/savedVoice";
import { MeetingAvatar } from "./MeetingAgents";
import { Standing } from "./Standing";
import { togetherLooks } from "./togetherLooks";
import { MeetingCad } from "./MeetingPortals";
import { agentsAt, frameTake, sceneTiles, type ReplayScene } from "./replayScene";
import { ExpandGlyph } from "../shell/glyphs";
import { NoteFace, shownNotes, useMarksOn } from "../shell/CardNotes";
import { MarginNotes } from "../shell/MarginNotes";
import type { Stand } from "../lib/marginNotes";
import { COLHEAD_H, CONTENT_PAD, ROWNUM_W, SECTION_HEADER, sectionBaseRect, getState, objectPixelSize, recordedSectionFlow, sectionFlow, liveFit, type PanelMeta, type NoteMeta, type SectionFlow, type AnyObject } from "../state/store";
import { CREW_FACES, CrewFace, faceThen } from "../shell/CrewFace";
import { PeerFace } from "../shell/Presence";
import { activeBoard } from "../sync/board";
import { toast, useUi } from "../state/ui";
import { meetingSeats, useRoster, type RosterCharacter } from "../characters/roster";
import { CadPreview } from "../cad/CadPreview";
import { MODEL_EXT } from "../cad/model";
import { renderMarkdown } from "../utils/markdown";
import { goToCard } from "./HuddleCall";
import { VoicePlayer } from "../notes/NoteCards";
import { clock, whoWhen } from "../notes/recorder";
import { colName } from "../lib/gridLines";
import { pastTable } from "./pastTable";
import "./replay.css";

// ---------- data: the timeline and the takes ----------

export interface ReplayData {
  timeline: ReplayTimeline;
  /** take id → its player (rebuilds the board at a time) */
  players: Map<string, TakePlayer>;
}

const timelines = new Map<string, Promise<ReplayData>>();

/** the timeline and every take it shows, fetched once per page (a session that ended doesn't change) */
export function loadReplay(sessionId: string, fresh = false): Promise<ReplayData> {
  if (fresh) timelines.delete(sessionId);
  let p = timelines.get(sessionId);
  if (!p) {
    p = (async () => {
      const timeline = await api<ReplayTimeline>(`/api/replay/${encodeURIComponent(sessionId)}`);
      const players = new Map<string, TakePlayer>();
      await Promise.all(
        timeline.takes.map(async (t) => {
          const bytes = new Uint8Array(await (await fetchFile(`/api/replay/takes/${encodeURIComponent(t.id)}`)).arrayBuffer());
          players.set(t.id, new TakePlayer(decodeTake(bytes)));
        }),
      );
      return { timeline, players };
    })();
    p.catch(() => timelines.delete(sessionId));
    timelines.set(sessionId, p);
  }
  return p;
}

export function useReplay(sessionId: string | undefined, fresh = false): { data: ReplayData | null; why: string | null; locked: boolean } {
  const [s, setS] = useState<{ data: ReplayData | null; why: string | null; locked: boolean }>({ data: null, why: null, locked: false });
  useEffect(() => {
    if (!sessionId) return;
    let on = true;
    setS({ data: null, why: null, locked: false });
    loadReplay(sessionId, fresh).then(
      (data) => on && setS({ data, why: null, locked: false }),
      (e: Error) => on && setS({ data: null, why: e.message, locked: e instanceof ApiError && (e.status === 404 || e.status === 403) }),
    );
    return () => {
      on = false;
    };
  }, [sessionId, fresh]);
  return s;
}

export const durationOf = (t: ReplayTimeline) => Math.max(1000, (t.session.endedAt ?? Date.now()) - t.session.startedAt);

// ---------- the clock: one transport, many readers ----------

export class Clock {
  t = 0;
  playing = false;
  speed = 1;
  readonly duration: number;
  /** Only saved notes can wait for a generated voice. Recordings always run at media speed. */
  cues?: ReturnType<typeof savedVoice>;
  skipPause?: (next: number) => number;
  private subs = new Set<() => void>();
  private raf = 0;
  private last = 0;
  version = 0;
  seekVersion = 0; // a forward seek can cross cues just like a tick, even at the same speed
  constructor(duration: number, t = 0, readonly notesOnly = false) {
    this.duration = duration;
    this.t = Math.min(duration, Math.max(0, t));
  }
  subscribe = (fn: () => void) => {
    this.subs.add(fn);
    return () => void this.subs.delete(fn);
  };
  private emit() {
    this.version++;
    for (const f of this.subs) f();
  }
  private tick = (now: number) => {
    if (!this.playing) return;
    const at = this.t;
    const speaking = this.cues?.speaking;
    const next = Math.min(this.duration, this.t + (now - this.last) * this.speed);
    const target = speaking ? next : this.skipPause?.(next) ?? next;
    this.t = this.cues?.advance(target) ?? target;
    this.last = now;
    if (this.t >= this.duration) this.playing = false;
    if (at !== this.t || speaking !== this.cues?.speaking || !this.playing) this.emit();
    if (this.playing) this.raf = requestAnimationFrame(this.tick);
  };
  play() {
    if (this.playing) return;
    if (this.t >= this.duration - (this.notesOnly ? 0 : 50)) {
      this.t = 0;
      this.cues?.reset(0);
    }
    this.playing = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
    this.emit();
  }
  pause() {
    this.playing = false;
    this.cues?.pause();
    cancelAnimationFrame(this.raf);
    this.emit();
  }
  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }
  seek(t: number) {
    this.seekVersion++;
    this.t = Math.min(this.duration, Math.max(0, t));
    this.cues?.reset(this.t);
    this.last = performance.now();
    this.emit();
  }
  setSpeed(s: number) {
    this.speed = s;
    this.emit();
  }
  destroy() {
    this.pause();
    this.subs.clear();
  }
}

/** re-render when the clock moves by at least `step` ms (or plays/pauses, or changes speed) */
function useClock(clock: Clock, step = 0) {
  const key = useCallback(() => `${step ? Math.floor(clock.t / step) : clock.t}|${clock.playing}|${clock.speed}|${clock.cues?.speaking ?? ""}`, [clock, step]);
  useSyncExternalStore(clock.subscribe, key);
  return clock;
}

/** keyboard on a replay: Space plays, ← → five seconds, J K L back / pause / forward ten */
function onTransportKey(clock: Clock, e: React.KeyboardEvent | KeyboardEvent) {
  const k = e.key;
  if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select")) return false;
  if (k === " " || k === "k" || k === "K") clock.toggle();
  else if (k === "ArrowLeft") clock.seek(clock.t - 5000);
  else if (k === "ArrowRight") clock.seek(clock.t + 5000);
  else if (k === "j" || k === "J") clock.seek(clock.t - 10_000);
  else if (k === "l" || k === "L") clock.seek(clock.t + 10_000);
  else return false;
  e.preventDefault();
  e.stopPropagation();
  return true;
}

export const clockText = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** about how long a line takes to say (2.6 words a second), as the server times an agent's seat */
const sayMs = (l: Pick<HuddleLine, "text">) => Math.min(30_000, 800 + (l.text.split(/\s+/).length / 2.6) * 1000);

// ---------- the transport: play, the scrub bar and its marks, speed ----------

export function Transport({ clock, timeline, compact = false }: { clock: Clock; timeline: ReplayTimeline; compact?: boolean }) {
  useClock(clock, compact ? 250 : 100);
  const bar = useRef<HTMLDivElement>(null);
  const t0 = timeline.session.startedAt;
  const d = clock.duration;
  const pct = (at: number) => `${Math.min(100, Math.max(0, ((at - t0) / d) * 100))}%`;
  const seekAt = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    clock.seek(((clientX - r.left) / Math.max(1, r.width)) * d);
  };
  const onDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    seekAt(e.clientX);
    const move = (ev: PointerEvent) => seekAt(ev.clientX);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const said = timeline.lines.filter((l) => l.source !== "system");
  return (
    <div className={`rp-transport${compact ? " is-compact" : ""}`} data-rp-transport>
      <button className="rp-play" onClick={(e) => (e.stopPropagation(), clock.toggle())} aria-label={clock.playing ? "Pause" : "Play"} data-tip={clock.playing ? "Pause (Space)" : "Play (Space)"} data-rp-play>
        {clock.playing ? <PauseGlyph /> : <PlayGlyph />}
      </button>
      <span className="rp-time" data-rp-time={Math.round(clock.t)}>
        {clockText(clock.t)}
        {!compact && <i> / {clockText(d)}</i>}
      </span>
      <div
        ref={bar}
        className="rp-bar"
        onPointerDown={onDown}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 15_000 : 5_000;
          if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            e.stopPropagation();
            clock.seek(Math.max(0, clock.t - step));
          } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            e.stopPropagation();
            clock.seek(Math.min(d, clock.t + step));
          } else if (e.key === "Home") {
            e.preventDefault();
            e.stopPropagation();
            clock.seek(0);
          } else if (e.key === "End") {
            e.preventDefault();
            e.stopPropagation();
            clock.seek(d);
          }
        }}
        role="slider"
        aria-label="Time in the session"
        aria-valuemin={0}
        aria-valuemax={Math.round(d / 1000)}
        aria-valuenow={Math.round(clock.t / 1000)}
        aria-valuetext={clockText(clock.t)}
        tabIndex={0}
        data-rp-bar
      >
        <span className="rp-track" />
        {timeline.recordings.map((r, i) => (
          <span key={`r${i}`} className="rp-rec" style={{ left: pct(r.startedAt), width: `calc(${pct(r.stoppedAt ?? t0 + d)} - ${pct(r.startedAt)})` }} />
        ))}
        {timeline.changes.map((c, i) => (
          <span key={`c${i}`} className="rp-mark is-grid" style={{ left: pct(c.at) }} />
        ))}
        {said.map((l) => (
          <span key={l.id} className={`rp-mark is-line${l.source === "agent" ? " is-agent" : ""}`} style={{ left: pct(l.at) }} />
        ))}
        {timeline.messages.map((m) => (
          <span key={m.id} className="rp-mark is-chat" style={{ left: pct(m.createdAt) }} />
        ))}
        <span className="rp-fill" style={{ width: pct(t0 + clock.t) }} />
        <span className="rp-thumb" style={{ left: pct(t0 + clock.t) }} />
      </div>
      {!compact && (
        <span className="rp-speeds" role="group" aria-label="Speed">
          {[1, 1.5, 2].map((s) => (
            <button key={s} className={`rp-speed${clock.speed === s ? " is-on" : ""}`} onClick={() => clock.setSpeed(s)} aria-pressed={clock.speed === s}>
              {s}×
            </button>
          ))}
        </span>
      )}
    </div>
  );
}

// ---------- the people: recordings in sync, portraits, agents talking ----------

/** keeps every <video> of a replay on the transport's clock: seeks when it's off by more than 0.25 s, nudges its rate for smaller drift */
function useVideoSync(clock: Clock, videos: React.MutableRefObject<Map<string, { el: HTMLVideoElement; m: ReplayMedia }>>, sound: boolean) {
  useEffect(() => {
    const sync = () => {
      for (const { el, m } of videos.current.values()) {
        const target = (clock.t - m.offset) / 1000;
        const len = (m.endedAt - m.startedAt) / 1000;
        const inside = target >= 0 && target <= len;
        el.muted = !sound;
        if (!inside) {
          if (!el.paused) el.pause();
          continue;
        }
        const drift = el.currentTime - target;
        if (!clock.playing) {
          if (!el.paused) el.pause();
          if (Math.abs(drift) > 0.04 && !el.seeking) el.currentTime = target;
          continue;
        }
        if (Math.abs(drift) > 0.25) {
          if (!el.seeking) el.currentTime = target;
          el.playbackRate = clock.speed;
        } else el.playbackRate = clock.speed * (1 - Math.max(-0.08, Math.min(0.08, drift * 0.5)));
        if (el.paused) void el.play().catch(() => {});
      }
    };
    sync();
    const off = clock.subscribe(sync);
    const t = setInterval(sync, 250);
    return () => {
      off();
      clearInterval(t);
      for (const { el } of videos.current.values()) el.pause();
    };
  }, [clock, videos, sound]);
}

function SyncedVideo({ m, register }: { m: ReplayMedia; register: (id: string, el: HTMLVideoElement | null, m: ReplayMedia) => void }) {
  const src = useFileSrc(m.url);
  return <video ref={(el) => register(m.fileId, el, m)} src={src} preload="auto" playsInline data-rp-video={m.person} data-rp-offset={m.offset} />;
}

/** The recording owns this sound. Scrubbing, replay and rate changes never run a synthesizer. */
function RecordedVoice({ line, offset, clock, sound, onDuration }: {
  line: HuddleLine; offset: number; clock: Clock; sound: boolean; onDuration: (duration: number) => void;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const sync = () => {
      const t = (clock.t - offset) / 1000;
      if (!clock.playing || t < 0 || t >= el.duration) return el.pause();
      if (!el.readyState) return;
      if (Math.abs(el.currentTime - t) > 0.25) el.currentTime = t;
      el.playbackRate = clock.speed;
      if (el.paused) void el.play().catch(() => {});
    };
    el.onloadeddata = sync;
    const release = meetingAudio(el, line.id, sync, () => el.pause());
    const off = clock.subscribe(sync);
    return () => {
      off();
      el.onloadeddata = null;
      release();
    };
  }, [clock, offset, line.id]);
  return <audio ref={ref} muted={!sound} data-rp-voice={line.speaker} onLoadedMetadata={e => onDuration(e.currentTarget.duration * 1000)} />;
}

/** the session's people and agents at the clock's time: a tile each, a shared screen large */
type StageProps = { clock: Clock; timeline: ReplayTimeline; sound: boolean; small?: boolean; srcFor?: (m: ReplayMedia) => ReplayMedia; scene?: ReplayScene };
export function Stage({ clock, timeline, sound, small = false, srcFor, scene }: StageProps) {
  useClock(clock, 200);
  const roster = useRoster();
  const chars = useMemo(() => meetingSeats(roster, timeline.agents), [roster, timeline.agents]);
  const videos = useRef(new Map<string, { el: HTMLVideoElement; m: ReplayMedia }>());
  const register = useCallback((id: string, el: HTMLVideoElement | null, m: ReplayMedia) => {
    if (el) videos.current.set(id, { el, m });
    else videos.current.delete(id);
  }, []);
  useVideoSync(clock, videos, sound);
  const media = timeline.media.map((m) => (srcFor ? srcFor(m) : m));
  const at = timeline.session.startedAt + clock.t;
  const clips = useMemo(() => timeline.lines.filter((l) => l.audio).reverse(), [timeline]);
  const clip = clips.find((l) => l.at <= at);
  const [length, setLength] = useState<{ id: string; ms: number }>();
  const covering = (m: ReplayMedia) => clock.t >= m.offset && clock.t <= m.offset + (m.endedAt - m.startedAt);
  const saying = (who: string, agent = false) => clock.playing && timeline.lines.some((l) =>
    l.speaker === who && l.source !== "system" && (l.source === "agent") === agent && at >= l.at && (!l.audio || l === clip)
    && at < l.at + (l.id === length?.id ? length.ms : sayMs(l)));
  const screen = media.find((m) => m.kind === "screen" && covering(m));
  const cams = media.filter((m) => m.kind !== "screen");
  const people = [...new Set([...timeline.people, ...cams.map((m) => m.person)])];
  const seatedAgents = !FLOWFORM && timeline.session.home === "board" ? agentsAt(timeline, at) : timeline.agents;
  const layout = scene && sceneTiles(scene, [
    ...people.map(name => ({ name, agent: false })), ...seatedAgents.map(name => ({ name, agent: true })),
  ], !!(scene.cad || screen));
  function placement(i: number, name: string) {
    const tile = layout?.tiles[i];
    if (!tile) return {};
    const { mode, ...bounds } = tile;
    return {
      "data-rp-portal": mode ? name : undefined, "data-mode": mode,
      animate: bounds, initial: false as const,
      transition: clock.playing ? { type: "spring" as const, stiffness: 420, damping: 38 } : { duration: 0 },
    };
  }
  const looks = togetherLooks(people);
  const tiles = people.map((p, i) => {
    const mine = cams.filter((m) => m.person === p);
    return (
      <motion.div key={p} {...placement(i, p)} className={`rp-tile${saying(p) ? " is-saying" : ""}`} data-rp-tile={p}>
        {mine.map((m) => (
          <div key={m.fileId} className={`rp-video${covering(m) ? "" : " is-off"}`}>
            <SyncedVideo m={m} register={register} />
          </div>
        ))}
        {!mine.some(covering) && (
          <span className="rp-portrait" data-rp-portrait={p}>
            <Standing name={p} look={looks[i]} />
          </span>
        )}
        <span className="rp-name">{p}</span>
      </motion.div>
    );
  });
  const agents = seatedAgents.map((a, i) => {
    const talking = saying(a, true);
    const mood: Mood = talking ? "talking" : "idle";
    return (
      <motion.div key={a} {...placement(people.length + i, a)} className={`rp-tile is-agent${talking ? " is-saying" : ""}`} data-rp-agent={a} data-mood={mood}>
        <div className="rp-agent-figure">
          <MeetingAvatar name={a} character={chars[a]} mood={mood} />
        </div>
        <span className="rp-name">
          <span className="rp-agent-mark">Agent</span>
          {a}
        </span>
      </motion.div>
    );
  });
  return (
    <div className={`rp-stage${scene ? " rp-scene" : ""}${screen ? " is-sharing" : ""}${small ? " is-small" : ""} n-${Math.min(6, people.length + seatedAgents.length)}`} data-rp-stage>
      {clip && <RecordedVoice line={clip} clock={clock} sound={sound} offset={clip.at - timeline.session.startedAt} onDuration={ms => setLength({ id: clip.id, ms })} />}
      {!screen && scene?.cad && <div className="rp-presentation" style={{ bottom: layout?.strip }}>{scene.cad}</div>}
      {screen && (
        <div className="rp-screen" style={{ bottom: layout?.strip }}>
          <SyncedVideo m={screen} register={register} />
          <span className="rp-name">{screen.person}'s screen</span>
        </div>
      )}
      <div className="rp-faces">
        {tiles}
        {agents}
      </div>
    </div>
  );
}

// Older ChatForm sessions have no recorded voices. Their media clock must never wait for synthesis.
function useSpeakAgents(clock: Clock, timeline: ReplayTimeline, voice: SharedVoice) {
  useLayoutEffect(() => {
    if (voice === "text") return;
    const lines = timeline.lines.filter(l => l.source === "agent" && !l.audio && l.text.trim());
    let next = 0;
    let last = Infinity;
    let seek = clock.seekVersion;
    let speed = clock.speed;
    let deadline = 0;
    let stop: (() => void) | undefined;
    const cancel = () => {
      stop?.();
      stop = undefined;
    };
    const sync = () => {
      const now = timeline.session.startedAt + clock.t;
      if (clock.seekVersion !== seek || clock.t < last) {
        // The first tick, a scrub or a replay. Include an exact transcript click, skip crossed lines.
        cancel();
        next = 0;
        while (next < lines.length && lines[next].at < now) next++;
      } else if (stop && (!clock.playing || speed !== clock.speed)) {
        cancel();
        next--; // restart only the interrupted line on resume or a rate change
      }
      last = clock.t;
      seek = clock.seekVersion;
      speed = clock.speed;
      if (!clock.playing) return;
      const before = next;
      while (next < lines.length && lines[next].at <= now) next++;
      // A slow local request or a backgrounded tab must not queue old dialogue.
      if (stop && now >= deadline) cancel();
      if (next === before) return;
      cancel();
      const line = lines[next - 1];
      deadline = line.at + sayMs(line);
      if (now >= deadline) return;
      const release = playSharedVoice(line.speaker, line.text, () => {
        if (stop === release) stop = undefined;
      }, speed);
      stop = release;
    };
    const off = clock.subscribe(sync);
    sync();
    return () => {
      off();
      cancel();
    };
  }, [clock, timeline, voice]);
}

// ---------- the transcript, following ----------

export function ReplayTranscript({ clock, timeline }: { clock: Clock; timeline: ReplayTimeline }) {
  useClock(clock, 250);
  const t0 = timeline.session.startedAt;
  const rows = useMemo(
    () =>
      [
        ...timeline.lines.map((l) => ({
          id: l.id, at: l.at, who: l.speaker, kind: l.source, text: l.text,
          card: clock.notesOnly && l.source === "agent" ? l.cardId : null,
        })),
        ...timeline.messages.filter((m) => m.type !== "huddle").map((m) => ({ id: m.id, at: m.createdAt, who: m.author, text: m.text || m.files.map((f) => f.name).join(", "), kind: "chat" as const, card: null })),
      ].sort((a, b) => a.at - b.at),
    [timeline, clock.notesOnly],
  );
  const now = t0 + clock.t;
  const current = clock.cues?.speaking ?? rows.filter((r) => r.at <= now).at(-1)?.id;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const line = box.current?.querySelector<HTMLElement>(`[data-rp-line="${CSS.escape(current ?? "")}"]`);
    const el = line?.closest<HTMLElement>(".rp-work-row") ?? line;
    const b = box.current;
    if (!el || !b) return;
    const top = el.offsetTop - b.offsetTop;
    if (top < b.scrollTop || top > b.scrollTop + b.clientHeight - el.offsetHeight) b.scrollTo({ top: Math.max(0, top - b.clientHeight / 3), behavior: "smooth" });
  }, [current]);
  return (
    <div ref={box} className="rp-lines wheel-own" data-rp-transcript>
      {rows.length === 0 && <p className="rp-note">Nothing was said or typed.</p>}
      {rows.map((r) => {
        const seek = <button key={r.id} className={`rp-line is-${r.kind}${r.id === current ? " is-now" : ""}${r.at > now ? " is-later" : ""}`} onClick={() => clock.seek(clock.notesOnly ? savedLineOffset(r.at - t0, clock.duration) : r.at - t0)} data-rp-line={r.id}>
          <time>{clockText(r.at - t0)}</time>
          {r.kind === "system" ? (
            <span className="rp-line-text">{r.text}</span>
          ) : (
            <>
              <b>
                {r.who}
                {r.kind === "agent" && <i className="rp-agent-mark">Agent</i>}
                {r.kind === "chat" && <i className="rp-chat-mark">in the channel</i>}
              </b>
              <span className="rp-line-text">{r.card?.startsWith("tbl_") ? spokenRows(r.text) : r.text}</span>
            </>
          )}
        </button>;
        return r.card ? <div className="rp-work-row" key={r.id}>
          {seek}
          <HuddleWork card={r.card} board={timeline.session.board} />
        </div> : seek;
      })}
    </div>
  );
}

// ---------- the grid as it was: a section drawn read-only from a rebuilt document ----------

/** One layout for the saved cards and the faces on top of them. */
export function drawing(doc: Y.Doc, sectionId: string, rect: { w: number; h: number }, skip?: (o: ObjectDoc) => boolean) {
  const maps = boardMaps(doc);
  const sec = maps.sections.get(sectionId);
  const objects = [...maps.objects.values()].filter(o => o.sectionId === sectionId
    && !(o.kind === "panel" && o.panel === "replay") && !skip?.(o));
  const about = notesThen(doc, objects);
  // the notes on a card go with it: laid out by their words of that moment, never drawn as cards of their own
  const laid = objects.map(o => (o.kind === "note" && about.byNote.has(o.id) ? { ...o, text: noteTextOf(doc, o) } : o));
  const flow = sec && recordedSectionFlow(sec, rect, laid as AnyObject[]);
  return { objects: objects.filter(o => !about.byNote.has(o.id)), flow };
}

/** the margin notes of a rebuilt document (protocol NoteDoc.about), by the card each is about, for the cards given */
export function notesThen(doc: Y.Doc, cards: ObjectDoc[]) {
  const byCard = new Map<string, NoteMeta[]>();
  const byNote = new Map<string, string>();
  if (FLOWFORM) return { byCard, byNote };
  const here = new Set(cards.map(o => o.id));
  for (const o of boardMaps(doc).objects.values()) {
    if (o?.kind !== "note" || !o.about || !here.has(o.about)) continue;
    byNote.set(o.id, o.about);
    byCard.set(o.about, [...(byCard.get(o.about) ?? []), { ...o, text: noteTextOf(doc, o) } as NoteMeta]);
  }
  return { byCard, byNote };
}

/** a card's notes as they were: beside it, or how many waited in its pill. Nothing here opens */
function OldNotes({ card, notes, stands }: { card: string; notes: NoteMeta[]; stands: Stand[] }) {
  const shown = shownNotes(notes, useMarksOn());
  const open = stands.filter(s => shown.some(n => n.id === s.id));
  const pill = shown.filter(n => !open.some(s => s.id === n.id));
  return (
    <div className="trail-marks">
      {open.length > 0 && <MarginNotes card={card} notes={shown} stands={open} still />}
      {pill.length > 0 && (
        <div className="cn mn-past-pill" data-rp-notes={pill.length}>
          <span className="cn-pill">
            <NoteFace note={pill[pill.length - 1]} size={20} />
            <span className="cn-count">{pill.length}</span>
          </span>
        </div>
      )}
    </div>
  );
}

function cardSize(o: ObjectDoc, flow?: SectionFlow) {
  const scale = flow?.scale.get(o.id) ?? 1;
  // a table is always as large as its cells, whatever the layout set aside for it (TableView.tsx draws it so)
  if (o.kind === "table" && !FLOWFORM) {
    const cells = objectPixelSize(o as AnyObject);
    return { w: cells.w * scale, h: cells.h * scale };
  }
  const size = flow?.size.get(o.id) ?? objectPixelSize(o as AnyObject);
  return { w: (flow?.wide.get(o.id) ?? size.w) * scale, h: (flow?.tall.get(o.id) ?? size.h) * scale };
}

const GLYPH: Record<string, string> = { note: "▤", table: "⊞", map: "◍", image: "▨", video: "▶", file: "▯", huddle: "◐", app: "◳", link: "↗", machine: "▣", agent: "✦", replay: "◷", chat: "#", grid: "▦", vector: "✎" };

const NO_STANDS: Stand[] = [];

/**
 * How a separate display draws what would fetch (presentation/paperFiles.tsx): a note's words with only its own grid's
 * pictures, a picture or clip from the original file, a file panel that is one. With it, no other face reads a file.
 */
export interface Paper {
  note(text: string): string;
  media(o: Extract<ObjectDoc, { kind: "media" }>): React.ReactNode;
  file(o: Extract<ObjectDoc, { kind: "panel" }>): React.ReactNode;
}

/** one card as it was: a note's words, a table's cells, a picture, a CAD file's still; anything else its mark and name */
export function OldCard({ o, doc, size, scale = 1, moment, paper }: { o: ObjectDoc; doc: Y.Doc; size: { w: number; h: number }; scale?: number; moment?: MeetingMoment; paper?: Paper }) {
  if (moment && o.kind === "panel" && o.panel === "huddle" && [o.id, o.transcriptOf].includes(moment.timeline.session.huddleId))
    return <PastMeeting moment={moment} transcript={!!o.transcriptOf} />;
  if (o.kind === "note") {
    // as the grid drew it: the live note's formatted side (renderMarkdown, which escapes the text first), its size
    // and whether it stands on its paper, on the live card's own classes; read-only
    const text = noteTextOf(doc, o);
    return (
      <div className={`frame-card note-card rp-past-note${o.bare ? " is-bare" : ""}`} data-rp-card={o.name}>
        <div className="note-inner rp-past-note-inner" data-size={o.size ?? "m"}>
          <div className="note-rendered rich-text rp-past-note-text" dangerouslySetInnerHTML={{ __html: (paper?.note ?? renderMarkdown)(text) }} />
        </div>
      </div>
    );
  }
  if (o.kind === "table" && FLOWFORM) return <BetaTable o={o} doc={doc} />;
  if (o.kind === "table" && o.folded)
    return (
      <div className="rp-card is-table is-sheet" data-rp-card={o.name} data-rp-folded style={scale === 1 ? undefined : { width: size.w / scale, height: size.h / scale, transform: `scale(${scale})` }}>
        <div className="rp-card-head">{o.name}</div>
      </div>
    );
  if (o.kind === "table") {
    const t = pastTable(doc, o, { w: size.w / scale, h: size.h / scale });
    return (
      <div className="rp-card is-table is-sheet" data-rp-card={o.name} style={scale === 1 ? undefined : { width: size.w / scale, height: size.h / scale, transform: `scale(${scale})` }}>
        <div className="rp-card-head">{o.name}</div>
        {/* on the sheet's own tracks: the column letters across the top, the row numbers down the side, every row the card has room for */}
        <div className="rp-cells" style={{ gridTemplateColumns: `${ROWNUM_W}px ${t.cols.map((w) => `${w}px`).join(" ")}`, gridTemplateRows: `${COLHEAD_H}px ${t.rows.map((h) => `${h}px`).join(" ")}` }}>
          <span className="rp-cells-corner" />
          {t.cols.map((_, c) => (
            <span key={`h${c}`} className="rp-cells-head">
              {colName(c)}
            </span>
          ))}
          {t.cells.map((row, r) => [
            <span key={`n${r}`} className="rp-cells-num">
              {r + 1}
            </span>,
            ...row.map((x, c) => (
              <span key={`${c},${r}`} className={x?.num ? "is-num" : undefined} data-bold={x?.bold || undefined} style={x?.align ? { textAlign: x.align } : undefined}>
                {x?.text}
              </span>
            )),
          ])}
        </div>
      </div>
    );
  }
  if (o.kind === "media") return paper ? paper.media(o) : <OldMedia o={o} w={size.w} />;
  // a chart draws the table as it was then: this document's cells, never the live sheet's
  if (o.kind === "panel" && o.panel === "chart")
    return (
      <div className="rp-card is-chart" data-rp-card={o.name}>
        <ChartFace title={o.name} data={chartOf(doc, o).data} w={o.w} h={o.h} />
      </div>
    );
  // a drawing as it was: that document's shapes (a separate display reads no file but its own, so its pictures stay out)
  if (o.kind === "panel" && o.panel === "vector") {
    const shapes = vectorNodesOf(doc, o.id);
    return (
      <div className="rp-card is-vector" data-rp-card={o.name}>
        <VectorFace nodes={paper ? shapes.filter((n) => !n.fills?.some((f) => f.kind === "image")) : shapes} art={vectorArtFrom(o.art)} name={o.name} />
      </div>
    );
  }
  const shown = o.kind === "panel" && o.panel === "file" && paper?.file(o);
  if (shown) return shown;
  if (!paper && o.kind === "panel" && o.panel === "file" && o.fileId && MODEL_EXT.test(o.name))
    return (
      <div className="rp-card is-cad" data-rp-card={o.name}>
        <CadPreview url={`/files/${o.fileId}`} name={o.name} />
      </div>
    );
  const kind = o.kind === "panel" ? o.panel : o.kind;
  return (
    <div className={`rp-card is-${kind}`} data-rp-card={o.name}>
      <span className="rp-card-glyph">{kind === "file" ? <CubeGlyph /> : (GLYPH[kind] ?? "▫")}</span>
      <span className="rp-card-name">{o.name}</span>
    </div>
  );
}

/** Foundation Beta's replays draw a table as they did: its first ten rows and six columns, as typed */
function BetaTable({ o, doc }: { o: Extract<ObjectDoc, { kind: "table" }>; doc: Y.Doc }) {
  const cells = tableCellsOf(doc, o.id);
  const rows = Math.min(o.rows, 10);
  const cols = Math.min(o.cols, 6);
  return (
    <div className="rp-card is-table" data-rp-card={o.name}>
      <div className="rp-card-head">{o.name}</div>
      <div className="rp-cells" style={{ gridTemplateColumns: `28px repeat(${cols}, minmax(0, 1fr))` }}>
        <span className="rp-cells-corner" />
        {Array.from({ length: cols }, (_, c) => (
          <span key={`h${c}`} className="rp-cells-head">
            {String.fromCharCode(65 + c)}
          </span>
        ))}
        {Array.from({ length: rows }, (_, r) => [
          <span key={`n${r}`} className="rp-cells-num">
            {r + 1}
          </span>,
          ...Array.from({ length: cols }, (_, c) => <span key={`${c},${r}`}>{cells[`${c},${r}`] ?? ""}</span>),
        ])}
      </div>
    </div>
  );
}

function OldMedia({ o, w }: { o: Extract<ObjectDoc, { kind: "media" }>; w: number }) {
  // a video in the past is its still, when it has one (a loop's first frame)
  const picture = o.media === "image" ? o.src : o.media === "video" && !FLOWFORM ? loopFileFrom(o.still) : undefined;
  const src = useFileSrc(picture ?? o.src, !!picture, FLOWFORM ? undefined : { width: w });
  // a voice or video note in the past draws as one: its player, which plays the archived clip (notes/NoteCards.tsx)
  if (o.media === "audio" || o.note)
    return (
      <div className="rp-card is-media is-note" data-rp-card={o.name}>
        <OldNote o={o} />
      </div>
    );
  return <div className="rp-card is-media" data-rp-card={o.name}>{picture && src ? <img src={src} alt={o.name} draggable={false} /> : <span className="rp-card-glyph">▶</span>}</div>;
}

function OldNote({ o }: { o: Extract<ObjectDoc, { kind: "media" }> }) {
  const src = useFileSrc(o.src);
  if (o.media === "audio") return <VoicePlayer src={src} peaks={o.note?.peaks} ms={o.note?.ms} caption={o.note ? whoWhen(o.note.byName, o.note.at) : o.name} label={o.name} />;
  return (
    <>
      {src && <video src={`${src}#t=0.05`} controls playsInline preload="metadata" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
      <span className="rp-card-glyph">{o.note ? `${whoWhen(o.note.byName, o.note.at)} · ${clock(o.note.ms)}` : o.name}</span>
    </>
  );
}

type MeetingMoment = { timeline: ReplayTimeline; at: number; stage?: boolean; focused?: boolean };

/** A recording never subscribes to the live room or today's transcript. */
function PastMeeting({ moment: { timeline, at, stage, focused }, transcript }: { moment: MeetingMoment; transcript: boolean }) {
  const lines = timeline.lines.filter((l) => l.at <= at && l.source !== "system");
  if (transcript) return <div className="rp-card meeting-past">
    <strong>Transcript · {timeline.session.name}</strong>
    {lines.slice(-5).map((l) => <p key={l.id}><b>{l.speaker}</b> {l.text}</p>)}
    {!lines.length && <p>Waiting for the first line…</p>}
  </div>;
  return <div className="rp-card meeting-past">
    {!focused && <strong>{timeline.session.name}</strong>}
    {!stage && <PastSeats timeline={timeline} at={at} line={lines.at(-1)} />}
  </div>;
}

function PastSeats({ timeline, at, line }: MeetingMoment & { line?: HuddleLine }) {
  const roster = useRoster();
  const chars = useMemo(() => meetingSeats(roster, timeline.agents), [roster, timeline.agents]);
  const agents = agentsAt(timeline, at);
  const speaking = line && at < line.at + sayMs(line) ? line.speaker : null;
  const looks = togetherLooks(timeline.people);
  return <div className="meeting-past-people">
    {[...timeline.people, ...agents].map((name, i) => <div key={i} className={speaking === name ? "is-saying" : ""}>
      {i >= timeline.people.length
        ? <MeetingAvatar name={name} character={chars[name]} mood={speaking === name ? "talking" : "idle"} />
        : <Standing name={name} look={looks[i]} />}
      <span className="rp-name">{name}</span>
    </div>)}
  </div>;
}

/** an agent's pointer in the past wears the picture known for its name then (CrewFace.tsx faceThen) */
function PastFace({ name, doc, meeting }: { name: string; doc: Y.Doc; meeting?: readonly string[] }) {
  const roster = useRoster();
  return <CrewFace name={name} character={faceThen(name, doc, roster, meeting)} size={18} />;
}

/** a pointer's name, with whose it is before it; `character`: the design page's, which has no server */
export function PastName({ name, agent, doc, meeting, character }: { name: string; agent: boolean; doc?: Y.Doc; meeting?: readonly string[]; character?: RosterCharacter }) {
  if (!CREW_FACES) return <span>{name}</span>;
  return (
    <span className="has-face">
      {!agent ? <PeerFace name={name} agent={false} size={18} /> : doc && !character ? <PastFace name={name} doc={doc} meeting={meeting} /> : <CrewFace name={name} character={character} size={18} />}
      <b>{name}</b>
    </span>
  );
}

/** the cards of a section in a rebuilt document, at their places; they move on short springs between moments */
export function OldCards({ doc, sectionId, availW, skip, cursors, origin, moment, layout, entering = false, paper }: {
  doc: Y.Doc; sectionId: string; availW: number; skip?: (o: ObjectDoc) => boolean;
  cursors?: ReturnType<TakePlayer["cursorsAt"]>; origin?: { x: number; y: number; fit: number };
  moment?: MeetingMoment; layout?: ReturnType<typeof drawing>;
  /** a card that wasn't there a moment ago comes in (a watched build); otherwise it is simply there */
  entering?: boolean;
  /** a separate display's way to draw words and files; the notes left on cards, and the faces beside them, stay off it */
  paper?: Paper;
}) {
  const { objects, flow } = layout ?? drawing(doc, sectionId, { w: availW, h: 800 }, skip);
  const notes = paper ? undefined : notesThen(doc, objects).byCard;
  const pos = flow?.pos;
  return (
    <>
      {objects.map((o) => {
        const p = pos?.get(o.id) ?? o;
        const { w, h } = cardSize(o, flow);
        return (
          <motion.div key={o.id} className={`rp-slot${entering ? " is-entering" : ""}`} initial={false} animate={{ x: CONTENT_PAD + p.x, y: CONTENT_PAD + p.y }} transition={{ type: "spring", stiffness: 420, damping: 38 }} style={{ width: w, height: h }} data-rp-obj={o.id}>
            <OldCard o={o} doc={doc} size={{ w, h }} scale={flow?.scale.get(o.id) ?? 1} moment={moment} paper={paper} />
            {notes?.has(o.id) && <OldNotes card={o.id} notes={notes.get(o.id)!} stands={flow?.notes.get(o.id) ?? NO_STANDS} />}
          </motion.div>
        );
      })}
      {cursors?.map((c, i) => {
        if (c.portal || c.cad) return null;
        let x: number | undefined;
        let y: number | undefined;
        if (c.t) {
          const p = pos?.get(c.t);
          if (p) {
            x = CONTENT_PAD + p.x + 24;
            y = CONTENT_PAD + p.y + 24;
          }
        } else if (origin && typeof c.x === "number" && typeof c.y === "number") {
          x = (c.x - origin.x) / origin.fit;
          y = (c.y - origin.y) / origin.fit;
        }
        if (x === undefined || y === undefined || x < 0 || y < 0) return null;
        return (
          <motion.span key={`${c.n}${i}`} className={`rp-cursor${c.a ? " is-agent" : ""}`} initial={false} animate={{ x, y }} transition={{ type: "spring", stiffness: 300, damping: 30 }} style={c.c && !c.a ? { color: c.c } : undefined} data-rp-cursor={c.n}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <path d="M2 1.5 13 8l-5 1.2L5.6 14Z" fill="currentColor" />
            </svg>
            <PastName name={c.n} agent={!!c.a} doc={doc} meeting={moment?.timeline.agents} />
          </motion.span>
        );
      })}
    </>
  );
}

/** the board's take at the clock: re-render only when a change or a cursor sample is crossed */
function useDocAt(clock: Clock, player: TakePlayer | undefined, t0: number) {
  const key = useCallback(() => {
    if (!player) return "-";
    const at = t0 + clock.t;
    return `${player.indexAt(at)}|${clock.playing ? Math.floor(clock.t / 100) : clock.t}|${clock.playing}`;
  }, [clock, player, t0]);
  useSyncExternalStore(clock.subscribe, key);
  if (!player) return null;
  const at = t0 + clock.t;
  return { doc: player.docAt(at), cursors: player.cursorsAt(at), version: player.version };
}

/** a take's section, read-only, fitted into a box (the Huddles tab's view of the grid) */
export function TakeView({ clock, timeline, takeId, player, playback }: { clock: Clock; timeline: ReplayTimeline; takeId: string; player: TakePlayer; playback?: Pick<StageProps, "sound" | "srcFor" | "small"> }) {
  const take = timeline.takes.find((t) => t.id === takeId)!;
  const at = useDocAt(clock, player, timeline.session.startedAt);
  const box = useRef<HTMLDivElement>(null);
  const [overview, setOverview] = useState(false);
  const [{ w, h }, setSize] = useState({ w: 640, h: 480 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const bounds = playback?.small && el.closest<HTMLElement>(".tl-meeting-takes");
    const measure = () => {
      if (el.clientWidth && (!bounds || bounds.clientHeight > 2)) {
        setSize({ w: el.clientWidth, h: bounds ? bounds.clientHeight - 2 : 480 });
      }
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (bounds) ro.observe(bounds);
    measure();
    return () => ro.disconnect();
  }, [playback?.small]);
  if (!at || !take.section) return null;
  const { objects: cards, sections } = boardMaps(at.doc);
  const section = (playback && cards.get(timeline.session.huddleId)?.sectionId) ?? take.section;
  const sec = sections.get(section);
  const tracks = sec?.parent ? sections.get(sec.parent)?.grid : readTracks(at.doc);
  const rect = sec && Array.isArray(tracks?.cols) && Array.isArray(tracks?.rows) ? sectionBaseRect(tracks, sec) : null;
  const layout = drawing(at.doc, section, rect ?? { w: 1180, h: 800 });
  const { objects, flow } = layout;
  const extW = Math.max(360, flow?.extent.w ?? 0);
  const extH = Math.max(200, flow?.extent.h ?? 0);
  const fit = Math.max(0.01, Math.min(1, w / extW, h / extH));
  const height = playback?.small ? h : Math.max(playback ? 320 : 0, Math.ceil(extH * fit));
  // The recorded section is fitted to a smaller box. Project its world points onto that drawing.
  const origin = rect && rect.w > 2 && rect.h > SECTION_HEADER + 2
    ? { x: rect.x + 1, y: rect.y + SECTION_HEADER + 1, fit: flow?.fit ?? 1 }
    : undefined;
  const frame = playback?.small ? frameTake({ w, h: height }, { w: extW, h: extH },
    meetingScene(cards, section, timeline.session.huddleId, flow, origin, at.cursors, 1, extW, extH), overview) : undefined;
  const scene = frame?.scene ?? (playback && meetingScene(cards, section, timeline.session.huddleId, flow, origin, at.cursors, fit, w, height));
  const transform = frame ? `translate(${frame.x}px, ${frame.y}px) scale(${frame.scale})` : `scale(${fit})`;
  const switchView = overview ? "Focus Huddle" : "Fit section";
  const sectionName = sec?.name ?? take.sectionName;
  return (
    <section className="rp-take" aria-label={`${take.boardName} as it was`} data-rp-take={take.id}>
      {!playback?.small && <header className="rp-take-head">
        <span className="rp-take-where">
          {take.boardName}
          {sectionName ? ` › ${sectionName}` : ""}
        </span>
        <span className="rp-dim">
          as it was at {clockText(clock.t)} · {take.updates} {take.updates === 1 ? "change" : "changes"} kept
        </span>
        <span className="rp-gap" />
        <button className="f-pill" onClick={(e) => {
          e.currentTarget.closest("dialog")?.close();
          goToCard(take.board, playback ? timeline.session.huddleId : section);
        }}>
          Open the grid
        </button>
      </header>}
      {take.truncated && <p className="rp-note is-warn">{take.truncated}.</p>}
      <div ref={box} className="rp-take-box" style={{ height: height + 2 }} data-rp-section={section} data-rp-count={objects.length}>
        <div className="rp-take-content" style={{ transform }}>
          <OldCards doc={at.doc} sectionId={section} layout={layout} availW={extW} cursors={at.cursors} origin={origin}
            moment={{ timeline, at: timeline.session.startedAt + clock.t, stage: !!playback, focused: frame?.canFocus && !overview }} />
        </div>
        {playback && <Stage clock={clock} timeline={timeline} {...playback} scene={scene} />}
        {frame?.canFocus && <button type="button" aria-label={switchView} data-tip={switchView}
          className="rp-fit-section f-pill" onClick={() => setOverview(v => !v)}>
          <ExpandGlyph size={14} inward={overview} />
        </button>}
      </div>
    </section>
  );
}

function meetingScene(
  cards: Y.Map<ObjectDoc>, section: string, portal: string, flow: SectionFlow | undefined,
  origin: { x: number; y: number; fit: number } | undefined, cursors: ReturnType<TakePlayer["cursorsAt"]>,
  fit: number, w: number, h: number,
): ReplayScene {
  const card = cards.get(portal);
  const p = flow?.pos.get(portal);
  const size = card && cardSize(card, flow);
  const room = size && card?.kind === "panel" && p
    ? { x: (p.x + CONTENT_PAD + 8) * fit, y: (p.y + CONTENT_PAD + 36) * fit,
        w: (size.w - 16) * fit, h: (size.h - 44) * fit }
    : { x: 0, y: 0, w, h };
  const portals = origin ? cursors.filter(c => c.portal).map(c => ({
    ...c, x: ((c.x ?? 0) - origin.x) / origin.fit * fit, y: ((c.y ?? 0) - origin.y) / origin.fit * fit,
  })) : [];
  const id = cursors.find(c => c.cad)?.cad;
  const model = id && cards.get(id);
  const cad = model && model.sectionId === section && model.kind === "panel" && model.panel === "file"
    && model.fileId && MODEL_EXT.test(model.name) ? <MeetingCad card={model} /> : undefined;
  return { w, h, room, portals, cad };
}

/** Only one take owns the session's sound, even when recording was stopped and restarted. */
export function GridPlayback({ data, clock, sound, srcFor, small }: Pick<StageProps, "clock" | "sound" | "srcFor" | "small"> & { data: ReplayData }) {
  useClock(clock, 100);
  const { timeline, players } = data;
  const now = timeline.session.startedAt + clock.t;
  const takes = timeline.takes.filter(t => t.section && players.has(t.id));
  const take = takes.filter(t => t.from <= now).at(-1) ?? takes[0];
  return <TakeView clock={clock} timeline={timeline} takeId={take.id} player={players.get(take.id)!} playback={{ sound, srcFor, small }} />;
}

// ---------- the session's replay (the Huddles tab) ----------

export function SessionReplay({ sessionId, readOnly = false, autoPlay = false, startAt }: { sessionId: string; readOnly?: boolean; autoPlay?: boolean; startAt?: number | null }) {
  // A meeting can still be receiving its last uploads when someone opens history.
  const { data, why, locked } = useReplay(sessionId, readOnly);
  if (!data) return <div className="rp-wrap">{why ? <p className="rp-note">{locked ? "This session isn't one you can replay." : why}</p> : <p className="rp-note"><Loading size="small">Opening the replay…</Loading></p>}</div>;
  return <SessionReplayView data={data} still={readOnly} autoPlay={autoPlay} startAt={startAt} />;
}

/** the whole replay, from data in hand (the design page hands it fixtures) */
export function SessionReplayView({ data, srcFor, onClock, still, autoPlay, startAt }: { data: ReplayData; autoPlay?: boolean; startAt?: number | null; srcFor?: (m: ReplayMedia) => ReplayMedia; onClock?: (c: Clock) => void; still?: boolean }) {
  const { timeline } = data;
  const clock = useMemo(() => new Clock(durationOf(timeline), startAt ? startAt - timeline.session.startedAt : 0), [timeline, startAt]);
  const gridPlayback = !FLOWFORM && timeline.session.home === "board" && timeline.takes.some(t => t.section && data.players.has(t.id));
  useEffect(() => {
    if (autoPlay) {
      const first = timeline.lines.find((line) => line.audio);
      const movement = [...data.players.values()].flatMap(p => p.frames.cursors.find(c => c.who.some(f => f.portal || f.cad))?.at ?? []);
      if (first) clock.seek(Math.max(0, Math.min(first.at, ...movement) - timeline.session.startedAt - 350));
      clock.play();
    }
    onClock?.(clock);
    (window as unknown as { __replayClock?: Clock }).__replayClock = clock;
    return () => clock.destroy();
  }, [clock, onClock, autoPlay, timeline, data]);
  const [sound, setSound] = useState(true);
  const spoken = timeline.lines.filter(l => l.audio).length;
  const [speak, setSpeak] = useState(false);
  const legacySpeech = timeline.session.home === "chat" && !spoken && timeline.lines.some(l => l.source === "agent" && l.text.trim());
  const voice = useSharedVoice(legacySpeech);
  const canSpeak = sound && !voice.pending && voice.current !== "text";
  useSpeakAgents(clock, timeline, speak && canSpeak ? voice.current : "text");
  const ui = useUi();
  const [putting, setPutting] = useState(false);
  const putClock = async (board: string, section: string | null) => {
    setPutting(true);
    try {
      const r = await api<{ result: { id: string } }>(`/api/boards/${encodeURIComponent(board)}/tools/add_replay`, { method: "POST", json: { session: timeline.session.id, ...(section ? { section } : {}), request_id: `clock:${timeline.session.id}:${board}` } });
      goToCard(board, r.result.id);
    } catch (e) {
      toast((e as Error).message, "bad");
    } finally {
      setPutting(false);
    }
  };
  const grids = [...new Map([...timeline.takes.map((t) => [t.board, t.section] as const), ...timeline.places.map((p) => [p.board, p.section] as const)]).entries()];
  return (
    <div className="rp-wrap" tabIndex={0} onKeyDown={(e) => onTransportKey(clock, e)} data-rp-session={timeline.session.id} aria-label="Replay">
      <div className="rp-top">
        <h3 className="rp-h">Replay</h3>
        <span className="rp-dim">
          {spoken > 0 && !timeline.media.length
            ? <>{timeline.agents.join(" · ")} · {spoken} {spoken === 1 ? "recorded line" : "recorded lines"}</>
            : <>{timeline.media.length} {timeline.media.length === 1 ? "recording" : "recordings"} · {timeline.lines.filter((l) => l.source !== "system").length} lines · {timeline.changes.length} grid {timeline.changes.length === 1 ? "change" : "changes"}</>}
        </span>
        <span className="rp-gap" />
        <label className="rp-check">
          <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> Sound
        </label>
        {legacySpeech && <label className="rp-check">
          <input type="checkbox" disabled={!canSpeak} checked={canSpeak && speak} onChange={(e) => setSpeak(e.target.checked)} />
          {voice.pending ? "Checking local voices…" : voice.current === "text" ? "Agent lines · text only" : "Say agents' lines aloud"}
        </label>}
        {!still && ui.role !== "viewer" && grids.map(([board, section]) => (
          <button key={board} className="f-pill is-accent" disabled={putting} onClick={() => void putClock(board, section)} data-rp-put={board}>
            Put the clock on its grid{grids.length > 1 ? ` · ${timeline.takes.find((t) => t.board === board)?.boardName ?? timeline.places.find((p) => p.board === board)?.boardName ?? board}` : ""}
          </button>
        ))}
      </div>
      <div className={gridPlayback ? "rp-main is-grid" : "rp-main"}>
        {gridPlayback ? <GridPlayback data={data} clock={clock} sound={sound} srcFor={srcFor} />
          : <Stage clock={clock} timeline={timeline} sound={sound} srcFor={srcFor} />}
        <ReplayTranscript clock={clock} timeline={timeline} />
      </div>
      <Transport clock={clock} timeline={timeline} />
      {timeline.gridHidden && <p className="rp-note">{timeline.gridHidden}</p>}
      {!gridPlayback && timeline.takes.map((t) => {
        const p = data.players.get(t.id);
        return p ? <TakeView key={t.id} clock={clock} timeline={timeline} takeId={t.id} player={p} /> : null;
      })}
    </div>
  );
}

// ---------- the clock card on a grid, and the section it rewinds ----------

export interface Rewind {
  sectionId: string;
  panelId: string;
  data: ReplayData;
  clock: Clock;
  takeId: string | null;
}
const rewinds = new Map<string, Rewind>();
const rewindSubs = new Set<() => void>();
let rewindVersion = 0;
function setRewind(sectionId: string, r: Rewind | null) {
  if (r) rewinds.set(sectionId, r);
  else rewinds.delete(sectionId);
  rewindVersion++;
  rewindSubs.forEach((f) => f());
}
export function useRewind(sectionId: string): Rewind | null {
  useSyncExternalStore(
    (f) => {
      rewindSubs.add(f);
      return () => rewindSubs.delete(f);
    },
    () => rewindVersion,
  );
  return rewinds.get(sectionId) ?? null;
}

const whenWords = (at: number) => new Date(at).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
const dayName = (at: number) => {
  const d = new Date(at);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
  return days === 0 ? "today" : days === 1 ? "yesterday" : `${d.toLocaleDateString([], { weekday: "long" })}`;
};

export function ReplayBody({ panel }: { panel: PanelMeta }) {
  const { data, locked, why } = useReplay(panel.sessionId);
  if (locked || (!data && why)) return <ClockCardLocked why={locked ? null : why} />;
  if (!data) return <div className="rp-clock is-loading"><Loading size="small">Opening the replay…</Loading></div>;
  return <ClockCard panel={panel} data={data} />;
}

export function ClockCardLocked({ why }: { why: string | null }) {
  return (
    <div className="rp-clock is-locked" data-rp-locked>
      <span className="rp-clock-lock" aria-hidden>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="3" y="7" width="10" height="7" rx="1.5" />
          <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
        </svg>
      </span>
      <span className="rp-clock-text">
        <b>A recorded huddle</b>
        <span className="rp-dim">{why ?? "From a conversation you're not in: only its people can replay it."}</span>
      </span>
    </div>
  );
}

function ClockCard({ panel, data }: { panel: PanelMeta; data: ReplayData }) {
  const { timeline } = data;
  const dur = durationOf(timeline);
  const clock = useMemo(() => new Clock(dur, dur), [dur]);
  const boardId = activeBoard()?.boardId;
  const takeId = useMemo(() => timeline.takes.find((t) => t.board === boardId && t.section === panel.sectionId)?.id ?? timeline.takes.find((t) => t.board === boardId)?.id ?? null, [timeline, boardId, panel.sectionId]);
  const [rewound, setRewound] = useState(false);
  useClock(clock, 500);
  // leaving "now" (a scrub, a play) rewinds the section; Back to now puts it back
  useEffect(
    () =>
      clock.subscribe(() => {
        if (!rewinds.has(panel.sectionId) && (clock.playing || clock.t < dur - 30)) {
          setRewind(panel.sectionId, { sectionId: panel.sectionId, panelId: panel.id, data, clock, takeId });
          setRewound(true);
        }
      }),
    [clock, dur, panel.sectionId, panel.id, data, takeId],
  );
  useEffect(
    () => () => {
      clock.destroy();
      if (rewinds.get(panel.sectionId)?.clock === clock) setRewind(panel.sectionId, null);
    },
    [clock, panel.sectionId],
  );
  useEffect(() => {
    const r = () => setRewound(rewinds.get(panel.sectionId)?.clock === clock);
    rewindSubs.add(r);
    return () => void rewindSubs.delete(r);
  }, [clock, panel.sectionId]);
  return <ClockCardView timeline={timeline} clock={clock} rewound={rewound} grid={Boolean(takeId)} onBack={() => backToNow(panel.sectionId)} />;
}

export function backToNow(sectionId: string) {
  const r = rewinds.get(sectionId);
  if (!r) return;
  r.clock.pause();
  r.clock.seek(r.clock.duration);
  setRewind(sectionId, null);
}

/** the clock card's face: the session's name, when, who, the transport (the design page draws it from fixtures) */
export function ClockCardView({ timeline, clock, rewound, grid, onBack }: { timeline: ReplayTimeline; clock: Clock; rewound: boolean; grid: boolean; onBack?: () => void }) {
  useClock(clock, 500);
  return (
    <div className={`rp-clock${rewound ? " is-rewound" : ""}${clock.playing ? " is-playing" : ""}`} onKeyDown={(e) => onTransportKey(clock, e)} tabIndex={0} data-rp-clock={timeline.session.id} data-rp-rewound={rewound ? "1" : "0"}>
      <div className="rp-clock-top">
        <span className="rp-clock-glyph" aria-hidden>
          ◷
        </span>
        <span className="rp-clock-title">{timeline.session.name}</span>
        <span className="rp-dim rp-clock-when">{whenWords(timeline.session.startedAt)}</span>
        {rewound && onBack ? (
          <button className="rp-clock-now" onClick={(e) => (e.stopPropagation(), onBack())} data-rp-now>
            Back to now
          </button>
        ) : null}
      </div>
      <Transport clock={clock} timeline={timeline} compact />
      <div className="rp-clock-foot rp-dim">
        {rewound ? (grid ? "This section is shown as it was. Only you see it." : "Nothing was kept on this grid: the conversation plays.") : `${[...timeline.people, ...timeline.agents].join(", ")} · ${grid ? "scrub to see this section as it was" : "play the conversation"}`}
      </div>
    </div>
  );
}

/**
 * Over a section whose clock is off "now": the section as it was (its live cards hidden under it, the clock
 * card left on top), a banner on its top edge and a small stage of the recordings. For this viewer only.
 */
export function SectionRewind({ sectionId }: { sectionId: string }) {
  const r = useRewind(sectionId);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!r) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        backToNow(sectionId);
      }
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [r, sectionId]);
  if (!r) return null;
  return (
    <div ref={ref} className="rp-rewind" data-rp-rewind={sectionId}>
      <style>{`[data-section-id="${sectionId}"] .section-content > .obj-slot:not([data-obj-id="${r.panelId}"]) { opacity: 0; pointer-events: none; } [data-section-id="${sectionId}"] { box-shadow: 0 0 0 2px var(--color-pulse), var(--shadow-pane); }`}</style>
      <span className="rp-rewind-ground" />
      <RewoundCards r={r} sectionId={sectionId} />
    </div>
  );
}

function RewoundCards({ r, sectionId }: { r: Rewind; sectionId: string }) {
  const player = r.takeId ? r.data.players.get(r.takeId) : undefined;
  const { timeline } = r.data;
  const at = useDocAt(r.clock, player, timeline.session.startedAt);
  const [sound, setSound] = useState(true);
  const inSection = !FLOWFORM && timeline.session.home === "board" && !!at;
  return <>
    {at && <PastSectionCards sectionId={sectionId} doc={at.doc} cursors={at.cursors} version={at.version}
      playback={inSection ? { timeline, clock: r.clock, sound } : undefined} />}
    {createPortal(<div className="rp-rewind-hud">
      <RewindBanner r={r} sectionId={sectionId} sound={sound} setSound={setSound} inSection={inSection} />
    </div>, document.body)}
  </>;
}

/**
 * A section's cards from a rebuilt document, laid out at the section's live width and fit, with the pointers that
 * were in it (world points brought into the section's content). The clock card's rewind and the timeline both draw
 * the past with it (timeline/TimelinePast.tsx).
 */
export function PastSectionCards({ sectionId, doc, cursors, version, only, moment, playback }: {
  sectionId: string; doc: Y.Doc; cursors?: ReturnType<TakePlayer["cursorsAt"]>; version: number;
  only?: (c: ReturnType<TakePlayer["cursorsAt"]>[number], origin: { x: number; y: number; fit: number; w: number; h: number }) => boolean;
  moment?: MeetingMoment;
  playback?: StageProps;
}) {
  const flow = sectionFlow(sectionId);
  const fit = liveFit.get(sectionId) ?? flow.fit;
  const st = getState();
  const sec = st.sections[sectionId];
  // world → this section's content: its body's corner, then its fit
  let origin: { x: number; y: number; fit: number } | undefined;
  const el = document.querySelector<HTMLElement>(`[data-section-id="${sectionId}"]`);
  if (sec && el) origin = { x: el.offsetLeft + 1, y: el.offsetTop + 1 + SECTION_HEADER, fit };
  const shown = only && origin && el ? cursors?.filter((c) => only(c, { ...origin!, w: el.offsetWidth, h: el.offsetHeight })) : cursors;
  const availW = Math.max(360, flow.availW);
  const layout = drawing(doc, sectionId, { w: el?.offsetWidth ?? availW, h: el?.offsetHeight ?? 800 });
  const scene = playback && el ? meetingScene(boardMaps(doc).objects, sectionId, playback.timeline.session.huddleId,
    layout.flow, origin, shown ?? [], 1, (el.offsetWidth - 2) / fit, (el.offsetHeight - SECTION_HEADER - 2) / fit) : undefined;
  return (
    <div className="rp-rewind-cards" data-rp-doc-version={version} data-rp-count={layout.objects.length} style={scene && { width: scene.w, height: scene.h }}>
      <OldCards doc={doc} sectionId={sectionId} layout={layout} availW={availW} cursors={shown} origin={origin}
        moment={playback ? { timeline: playback.timeline, at: playback.timeline.session.startedAt + playback.clock.t, stage: true } : moment} />
      {playback && <Stage {...playback} scene={scene} />}
    </div>
  );
}

export function RewindBanner({ r, sectionId, sound, setSound, inSection }: {
  r: Rewind; sectionId: string; sound: boolean; setSound: (sound: boolean) => void; inSection?: boolean;
}) {
  const clock = useClock(r.clock, 250);
  const t = r.data.timeline;
  const at = t.session.startedAt + clock.t;
  const sectionName = getState().allSections?.[sectionId]?.name ?? t.takes.find((k) => k.id === r.takeId)?.sectionName ?? null;
  const line = t.lines.filter((l) => l.source !== "system" && l.at <= at && at <= l.at + Math.max(4000, sayMs(l))).at(-1);
  return (
    <>
      <div className="rp-banner" role="status" data-rp-banner={sectionId}>
        <span className="rp-banner-dot" aria-hidden />
        <span className="rp-banner-text">
          Viewing <b>{clockText(clock.t)}</b> into {dayName(t.session.startedAt)}'s huddle{sectionName ? <> · {sectionName}</> : null}
        </span>
        <span className="rp-dim rp-banner-note">{r.takeId ? "as it was · only you see this" : "nothing was kept on this grid"}</span>
        <span className="rp-gap" />
        <label className="rp-check">
          <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> Sound
        </label>
        <button className="rp-banner-now" onClick={() => backToNow(sectionId)} data-rp-back>
          Back to now <kbd>Esc</kbd>
        </button>
      </div>
      {(!inSection || line) && <div className="rp-floating" data-rp-floating>
        {!inSection && <Stage clock={r.clock} timeline={t} sound={sound} small />}
        {line && (
          <p className="rp-floating-line">
            <b>{line.speaker}</b> {line.text}
          </p>
        )}
      </div>}
    </>
  );
}

// ---------- glyphs ----------

function PlayGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M3.5 2.2v9.6L11.6 7Z" fill="currentColor" />
    </svg>
  );
}
function PauseGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <rect x="3" y="2.2" width="2.8" height="9.6" rx="0.8" fill="currentColor" />
      <rect x="8.2" y="2.2" width="2.8" height="9.6" rx="0.8" fill="currentColor" />
    </svg>
  );
}

/** The primary action replays the latest recording for this viewer. Placing
 * an additional clock on a shared Grid is a separate, explicit Archive action. */
export function LatestReplay({ panel, boardId, live, play }: {
  panel: PanelMeta; boardId: string; live: boolean;
  play?: (id: string, at: number, review: boolean) => React.ReactNode;
}) {
  const [s, setS] = useState<{ id: string; at: number; review: boolean } | null>(null);
  useEffect(() => {
    setS(null);
    if (live) return;
    let on = true;
    api<{ sessions: Array<{ id: string; started_at: number; recordings?: unknown[]; people: string[]; agents?: string[]; ended_at: number | null }> }>(`/api/huddles/${encodeURIComponent(panel.id)}?board=${encodeURIComponent(boardId)}`)
      .then(({ sessions }) => {
        const last = sessions[0];
        if (!on || !last?.ended_at || !last.recordings?.length) return;
        setS({ id: last.id, at: last.started_at, review: !last.people?.length && !!last.agents?.length });
      })
      .catch(() => {});
    return () => { on = false; };
  }, [live, panel.id, panel.huddle?.lastEndedAt, boardId]);
  if (live || !s) return null;
  if (play) return play(s.id, s.at, s.review);
  return <ReplayClockButton panel={panel} boardId={boardId} session={s.id} legacy />;
}

export function ReplayClockButton({ panel, boardId, session, legacy }: { panel: PanelMeta; boardId: string; session: string; legacy?: boolean }) {
  const ui = useUi();
  const [busy, setBusy] = useState(false);
  if (ui.role === "viewer" || activeBoard()?.isReadOnly) return null;
  const add = async () => {
    setBusy(true);
    try {
      const at = panel.float ? { x: panel.x, y: panel.y + panel.h + 24 } : {};
      await api(`/api/boards/${encodeURIComponent(boardId)}/tools/add_replay`, { method: "POST", json: { session, section: panel.sectionId, ...at, request_id: `replay-here:${session}:${panel.sectionId}` } });
      if (!legacy) toast("Replay clock added to this section", "ok");
    } catch (e) {
      toast((e as Error).message, "bad");
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className={legacy ? "f-pill is-accent" : "f-pill"} disabled={busy} onClick={() => void add()} data-replay-here={session}>
      {legacy ? "◷ Replay here" : "Add clock to section"}
    </button>
  );
}

function CubeGlyph() {
  return (
    <svg width="40" height="40" viewBox="0 0 56 56" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
      <path d="M28 6 48 17v22L28 50 8 39V17Z" />
      <path d="M8 17l20 11 20-11M28 28v22" />
    </svg>
  );
}

/**
 * The recording going on now, wherever it was started from.
 *
 * It belongs to the window, not to the pane that started it: closing the clipboard, or turning to
 * another tool, leaves it running, and a pill says so. One recording at a time. Foundation's other
 * windows on this computer (the clipboard from the tray, the strip over the desktop) follow it over
 * a BroadcastChannel and can stop, pause, write on it or throw it away: whoever is looking has a
 * way out.
 */
import { useSyncExternalStore } from "react";
import { clipFileName, clipId, sharedName, sourceOf, type Clip, type FrameInfo, type Line, type Moment, type MomentTag, type Rect } from "./clip";
import { captureStrip, clipboardRoom } from "./shell";
import { listenTo, type Engine, type Listener } from "./speech";
import { addClip, FileFailure, patchClip, removeClips, type ClipPatch } from "./store";
import { names, salt, startTake, type Take, type Room, type TakeInputs, type TakePhase } from "./take";

export interface LiveTake {
  id: string;
  kind: "video" | "audio";
  phase: TakePhase;
  ms: number;
  /** seconds left of the countdown */
  count: number;
  mic: boolean;
  sound: boolean;
  camera: boolean;
  /** loudness now, 0..1 */
  me: number;
  others: number;
  engine: Engine | null;
  /** its words were wanted, and nothing here can write them down */
  unwritten: boolean;
  note: string;
  moments: Moment[];
  lines: Line[];
  missed: number;
  said: string | null;
}

export interface StartOptions extends TakeInputs {
  kind: "video" | "audio";
  engine: Engine | null;
  unwritten: boolean;
  keepSound: boolean;
  countdown: number;
  /** record a part of what is shared: asked over the page once it is (RecorderHost.tsx) */
  area: boolean;
}

export type Command =
  | { do: "stop" }
  | { do: "discard" }
  | { do: "restart" }
  | { do: "pause" }
  | { do: "skip" }
  | { do: "note"; note: string }
  | { do: "mark"; text: string; tag: MomentTag; at?: number }
  | { do: "unmark"; id: string };

type Wire = { t: "live"; live: LiveTake | null } | { t: "landed"; landed: Landed } | { t: "command"; command: Command } | { t: "who" };

/** how the last recording ended: the clip it became, or why there is none */
export interface Landed {
  id: string | null;
  kind: "video" | "audio";
  said: string | null;
  at: number;
}

let own: { take: Take; listener: Listener | null; /** says how it stands now, to this window and the others */ tick: () => void; timer: number; saved: number; state: LiveTake } | null = null;
/** a recording another window holds, and when it last said so */
let theirs: { live: LiveTake; seen: number } | null = null;
let landed: Landed | null = null;
/** transcripts still being written down after their recording stopped, by clip */
let finishing: ReadonlyMap<string, () => number> = new Map();

/** a shared screen waiting for the person to pull a part of it */
export interface AreaAsk {
  width: number;
  height: number;
  frame: HTMLCanvasElement;
  answer: (rect: Rect | null) => void;
}
let asking: AreaAsk | null = null;
/** how many clipboards this window is showing: with none, a small pill stands in for the live panel */
let boards = 0;

const subs = new Set<() => void>();
const wire = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("foundation-recorder");
const tell = (m: Wire) => wire?.postMessage(m);
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));

/** the holder speaks five times a second. Quiet for a while (its page may be hidden, its timers held back), it is
 * asked, which wakes it; still quiet, its window is gone. */
const ASK_MS = 2500;
export const LOST_MS = 8000;

export const getLive = () => own?.state ?? theirs?.live ?? null;
export const useLive = () => useSyncExternalStore(subscribe, getLive, getLive);
export const useLanded = () => useSyncExternalStore(subscribe, () => landed, () => landed);
export const useFinishing = () => useSyncExternalStore(subscribe, () => finishing, () => finishing);
export const getAreaAsk = () => asking;
export const useAreaAsk = () => useSyncExternalStore(subscribe, () => asking, () => asking);
export const useBoardShown = () => useSyncExternalStore(subscribe, () => boards > 0, () => false);
/** a clipboard is on the screen in this window; the returned function says it is gone */
export function boardShown(): () => void {
  boards++;
  emit();
  return () => {
    boards--;
    emit();
  };
}
/** what the last recording had to say has been read */
export function clearLanded(): void {
  landed = null;
  emit();
}
/** this window holds the recording: closing it would end it */
export const holdsTake = () => !!own;

function change(patch: Partial<LiveTake>) {
  if (!own) return;
  own.state = { ...own.state, ...patch };
  emit();
}

wire?.addEventListener("message", (e: MessageEvent<Wire>) => {
  const m = e.data;
  if (m.t === "command") return void (own && command(m.command));
  // a hidden page's timer may be a minute behind: being asked brings it up to now
  if (m.t === "who") return void own?.tick();
  if (own) return;
  if (m.t === "landed") landed = m.landed;
  else theirs = m.live ? { live: m.live, seen: Date.now() } : null;
  emit();
});
if (typeof window !== "undefined") {
  tell({ t: "who" });
  window.setInterval(() => {
    const quiet = theirs ? Date.now() - theirs.seen : 0;
    if (quiet > ASK_MS) tell({ t: "who" });
    if (quiet < LOST_MS) return;
    theirs = null;
    emit();
  }, 1000);
  window.addEventListener("beforeunload", (e) => own && e.preventDefault());
}

const words = (s: LiveTake): ClipPatch => ({ note: s.note, moments: s.moments, lines: s.lines, missed: s.missed });
const nowhere: Rect = { x: 0, y: 0, w: 0, h: 0 };
const meetingClip = (s: LiveTake, at: number): Clip => ({
  id: s.id, kind: "audio", at, width: 0, height: 0, name: clipFileName(at, "audio", names()),
  source: { mode: "screen", rect: nowhere, screen: nowhere, scale: 1 }, marks: [], ms: s.ms, ...words(s), note: s.note,
});

/** a person pressed Record. Resolves at once; what becomes of it is `useLive`, then `useLanded`. */
export function startSession(opts: StartOptions): void {
  if (getLive()) return opts.camera?.track.stop();
  landed = null;
  const id = clipId(Date.now(), salt());
  /** what listens to this take, if anything does */
  const ears: { now: Listener | null } = { now: null };
  const lines: Line[] = [];
  let missed = 0;
  /** the clip is stored: a line that comes now goes straight to it */
  let stored = false;
  let strip = false;
  const heard = () => {
    lines.sort((a, b) => a.at - b.at);
    if (own?.state.id === id) change({ lines: [...lines], missed });
    if (stored) void patchClip(id, { lines: [...lines], missed });
  };

  const area = (screen: HTMLVideoElement) =>
    new Promise<Rect | null>((resolve) => {
      const frame = document.createElement("canvas");
      frame.width = screen.videoWidth;
      frame.height = screen.videoHeight;
      frame.getContext("2d")!.drawImage(screen, 0, 0);
      asking = { width: frame.width, height: frame.height, frame, answer: (rect) => ((asking = null), emit(), resolve(rect)) };
      emit();
    });

  /** what the window was last grown for. While a part of the screen is recorded the clipboard is kept out of the
   * picture: what was pulled is what was under it, and what is recorded is what was pulled. */
  let need: Room = null;
  const room = (next: Room) => {
    need = next;
    return clipboardRoom(next, next !== null || (opts.area && own?.state.id === id)).catch(() => {});
  };

  const take = startTake({
    ...opts,
    room,
    area: opts.area ? area : undefined,
    onSaid: (said) => own?.state.id === id && change({ said }),
    onBegin(voices) {
      if (own?.state.id !== id) return;
      // begun again: what was said and marked belonged to the take that was thrown away
      ears.now?.drop();
      lines.length = missed = 0;
      change({ lines: [], moments: [], missed: 0 });
      ears.now = opts.engine && (voices.me || voices.others)
        ? listenTo(opts.engine, voices, {
            onLine: (l) => (lines.push(l), heard()),
            onMissed: () => (missed++, heard()),
            onFailed: (said) => own?.state.id === id && change({ said, engine: null }),
          })
        : null;
      own.listener = ears.now;
      // a meeting is on the clipboard from its first second, so a crash costs its sound and not its notes
      if (opts.kind === "audio") void addClip(meetingClip(own.state, Date.now()), {}).catch(() => {});
    },
  });

  own = {
    take, listener: null, tick: () => {}, saved: Date.now(), timer: 0,
    state: { id, kind: opts.kind, phase: "choosing", ms: 0, count: 0, mic: opts.mic, sound: opts.sound, camera: !!opts.camera, me: 0, others: 0, engine: opts.engine, unwritten: opts.unwritten, note: "", moments: [], lines: [], missed: 0, said: null },
  };
  own.tick = () => {
    if (!own) return;
    const s = own.take.status();
    // the screen was shared: the desktop gets a strip with Stop on it, wherever the person goes next
    if (!strip && s.phase !== "choosing" && s.phase !== "saving") void captureStrip((strip = true)).catch(() => {});
    change({ ...s, me: own.take.level("me"), others: own.take.level("others") });
    tell({ t: "live", live: own.state });
    if (opts.kind === "audio" && s.phase !== "saving" && s.ms > 0 && Date.now() - own.saved > 10_000) {
      own.saved = Date.now();
      void patchClip(id, { ...words(own.state), ms: s.ms }).catch(() => {});
    }
  };
  own.timer = window.setInterval(own.tick, 200);
  emit();

  void (async () => {
    let end: Landed = { id: null, kind: opts.kind, said: null, at: Date.now() };
    try {
      const got = await take.done;
      const state = own!.state;
      if (!got) {
        ears.now?.drop();
        if (opts.kind === "audio") await removeClips([id]);
      } else {
        const base: FrameInfo = { id: got.at, kind: "video", width: got.rect.w, height: got.rect.h, x: 0, y: 0, scale: window.devicePixelRatio || 1, windows: [], front: null };
        const clip: Clip = opts.kind === "audio"
          ? { ...meetingClip(state, got.at), ms: got.ms, ...(got.blob ? { voice: { ms: got.ms, mime: got.blob.type } } : {}) }
          : {
              id, kind: "video", at: got.at, width: got.width, height: got.height, name: clipFileName(got.at, "video", names()),
              source: sourceOf({ ...base, front: sharedName(got.label) ? { ...got.rect, title: sharedName(got.label), app: "" } : null }, got.area ? "region" : "screen", got.rect, null),
              marks: [], ms: got.ms, ...(got.camera ? { camera: got.camera } : {}), ...words(state), note: state.note,
            };
        end.id = id;
        await addClip(clip, { ...(got.blob ? { [opts.kind === "audio" ? "voice" : "video"]: got.blob } : {}), ...(got.thumb ? { thumb: got.thumb } : {}) }).catch((e) => {
          if (!(e instanceof FileFailure)) throw e;
          end.said = e.message;
        });
        end.said ??= state.said;
        stored = true;
        // a line heard while it was being stored is in neither
        if (lines.length !== state.lines.length || missed !== state.missed) heard();
        const l = ears.now;
        if (l) {
          finishing = new Map(finishing).set(id, l.waiting);
          void l.finish().finally(() => {
            const left = new Map(finishing);
            left.delete(id);
            finishing = left;
            emit();
          });
        }
      }
    } catch (e) {
      ears.now?.drop();
      // a picker that was closed is an answer, not a failure
      const refused = ["NotAllowedError", "AbortError"].includes((e as { name?: string })?.name ?? "");
      end = { ...end, id: null, said: refused ? null : (e as Error).message || "The recording failed." };
    } finally {
      if (own?.state.id === id) {
        window.clearInterval(own.timer);
        own = null;
        asking = null;
        if (strip) void captureStrip(false).catch(() => {});
        // a picker still open has its room until it is answered (take.ts)
        if (need !== "picker") void room(null);
      }
      landed = end;
      tell({ t: "live", live: null });
      tell({ t: "landed", landed: end });
      emit();
    }
  })();
}

/** from whichever window the person is looking at */
export function command(c: Command): void {
  if (!own) {
    if (theirs) tell({ t: "command", command: c });
    return;
  }
  const { take, state } = own;
  if (c.do === "stop") take.stop();
  else if (c.do === "discard") take.discard();
  else if (c.do === "restart") take.restart();
  else if (c.do === "skip") take.skip();
  else if (c.do === "pause") {
    take.togglePause();
    own.listener?.pause(take.status().phase === "paused");
  } else if (c.do === "note") return change({ note: c.note });
  else if (c.do === "mark") {
    if (!c.text.trim()) return;
    return change({ moments: [...state.moments, { id: salt(), at: Math.round(c.at ?? take.status().ms), text: c.text.trim(), tag: c.tag }] });
  } else return change({ moments: state.moments.filter((m) => m.id !== c.id) });
  change(take.status());
}

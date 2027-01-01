/**
 * Taking a capture: from a pick on a grabbed screen to a clip on the clipboard.
 *
 * Two ways to get a screen to pick from. In Foundation's desktop app the shell grabs it and opens
 * the stage window over it (captureWindow.tsx). In a page by itself, the browser's own "choose
 * what to share" asks the person, one frame of the answer is kept, and the same stage is drawn
 * over the page (ClipBoard.tsx). Either way the pick ends here.
 */
import { clipFileName, clipId, sharedName, sourceOf, type Clip, type FrameInfo, type PickMode, type Rect, type ScreenWindow } from "./clip";
import { loadChoice, openOne } from "../lib/media";
import { videoLayout, type InsetSize, type Position } from "./videoLayout";
import { crop, thumbnail } from "./marks";
import { addClip, FileFailure, getClips } from "./store";
import { audioMeter, type Meter } from "../notes/recorder";
import { withWebmDuration } from "../utils/webmDuration";

export interface Pick {
  mode: PickMode;
  rect: Rect;
  win?: ScreenWindow | null;
}

export const salt = () => Math.random().toString(36).slice(2, 8);
export const names = () => getClips().map((c) => c.name);

/** a picked part of a grabbed screen becomes a picture on the clipboard */
export async function keepPicture(info: FrameInfo, frame: CanvasImageSource, pick: Pick): Promise<Clip> {
  const at = Date.now();
  const { rect } = pick;
  const original = await crop(frame, rect.x, rect.y, rect.w, rect.h);
  const clip: Clip = {
    id: clipId(at, salt()),
    kind: "image",
    at,
    width: rect.w,
    height: rect.h,
    name: clipFileName(at, "image", names()),
    source: sourceOf(info, pick.mode, rect, pick.win),
    note: "",
    marks: [],
  };
  await addClip(clip, { original, image: original, thumb: await thumbnail(original) });
  // as the system's own snip does: the picture is on the system clipboard too, ready to paste
  void copyPicture(original).catch(() => {});
  return clip;
}

/** the most pictures brought onto the clipboard at once: it holds CLIP_MAX, and the oldest make room */
const KEEP_AT_ONCE = 10;
/** an SVG says no size, or a tiny one: it is drawn at least this large */
const ICON_PX = 512;

/** pictures and icons a person brings to the clipboard themselves; what isn't a picture is counted, not kept */
export async function keepFiles(files: readonly File[]): Promise<{ kept: number; refused: number }> {
  let kept = 0;
  let folder: FileFailure | null = null;
  for (const file of files.filter((f) => f.type.startsWith("image/")).slice(0, KEEP_AT_ONCE)) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const [nw, nh] = [img.naturalWidth || ICON_PX, img.naturalHeight || ICON_PX];
      const up = file.type === "image/svg+xml" ? Math.max(1, ICON_PX / Math.max(nw, nh)) : 1;
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(nw * up);
      canvas.height = Math.round(nh * up);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      const rect = { x: 0, y: 0, w: canvas.width, h: canvas.height };
      const original = await crop(canvas, 0, 0, rect.w, rect.h);
      const at = Date.now();
      const clip: Clip = { id: clipId(at, salt()), kind: "image", at, width: rect.w, height: rect.h, name: clipFileName(at, "image", names()), title: file.name.replace(/\.[a-z0-9]+$/i, ""), source: { mode: "screen", title: file.name, rect, screen: rect, scale: 1 }, note: "", marks: [] };
      await addClip(clip, { original, image: original, thumb: await thumbnail(original) });
      kept++;
    } catch (e) {
      // on the clipboard, and its folder refused it; anything else is a file that can't be read as the picture it says it is
      if (e instanceof FileFailure) {
        kept++;
        folder = e;
      }
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  if (folder) throw folder;
  return { kept, refused: files.length - kept };
}

/** put a picture on the system clipboard; refuses quietly where the page may not */
export async function copyPicture(png: Blob): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
}

// ---------------------------------------------------------------- a screen from the browser's own picker

/**
 * Ask the browser for a screen, a window or a tab (its own dialog, the person's choice) and keep
 * one frame of it. For a page with no desktop shell under it.
 */
export async function grabWithPicker(): Promise<{ info: FrameInfo; frame: ImageBitmap }> {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  try {
    const video = document.createElement("video");
    video.srcObject = stream;
    video.muted = true;
    await video.play();
    // the first frames of a share can be blank while the picker closes
    await new Promise((r) => setTimeout(r, 250));
    const frame = await createImageBitmap(video);
    const label = sharedName(stream.getVideoTracks()[0]?.label ?? "");
    const surface = { x: 0, y: 0, w: frame.width, h: frame.height, title: label, app: "" };
    return { frame, info: { id: Date.now(), kind: "image", width: frame.width, height: frame.height, x: 0, y: 0, scale: window.devicePixelRatio || 1, windows: [], front: label ? surface : null } };
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

// ---------------------------------------------------------------- a recording, or a meeting's sound

/** the sources a person switched on before pressing Record; nothing is opened until they press it */
export interface TakeInputs {
  /** the person's own voice */
  mic: boolean;
  /** what the computer plays: the others on a call, a video's sound */
  sound: boolean;
  camera?: { track: MediaStreamTrack; position: Position; size: InsetSize };
}

/** what a recording needs of the window it was started in: room for the browser's picker, room to pull an area, or no more than it had */
export type Room = "picker" | "area" | null;

export type TakePhase = "choosing" | "area" | "counting" | "recording" | "paused" | "saving";

export interface TakeOptions extends TakeInputs {
  /** "audio" is a meeting: the screen is asked for only to hear the computer's sound, and its picture is dropped at once */
  kind: "video" | "audio";
  /** seconds counted down before a video begins */
  countdown: number;
  /** keep a meeting's sound; without it only the notes and the words are kept */
  keepSound: boolean;
  /** ask for a part of the shared screen, in the video's own pixels; null calls the recording off */
  area?: (screen: HTMLVideoElement) => Promise<Rect | null>;
  /** make the window as large as this needs, before it is shown */
  room?: (need: Room) => Promise<void>;
  /** something the person should know that doesn't end the recording */
  onSaid: (text: string) => void;
  /** the recording has begun (again, after a restart): what can be listened to */
  onBegin?: (voices: { me: MediaStream | null; others: MediaStream | null }) => void;
}

export interface TakeResult {
  /** null for a meeting whose sound was not kept */
  blob: Blob | null;
  thumb: Blob | null;
  width: number;
  height: number;
  ms: number;
  /** when it began */
  at: number;
  /** what the browser calls the shared surface */
  label: string;
  /** the picked area, or the whole picture */
  rect: Rect;
  area: boolean;
  camera?: Position;
}

export interface Take {
  /** stop and keep it */
  stop(): void;
  /** stop and throw it away; also closes a picker, an area pick or a countdown */
  discard(): void;
  /** throw away what is recorded and begin again with the same sources */
  restart(): void;
  togglePause(): void;
  /** begin now, without the rest of the countdown */
  skip(): void;
  status(): { phase: TakePhase; ms: number; count: number };
  /** loudness now, 0..1 */
  level(who: "me" | "others"): number;
  /** the recording, or null if it was thrown away */
  done: Promise<TakeResult | null>;
}

const VIDEO_MIMES = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
const AUDIO_MIMES = ["audio/webm;codecs=opus", "audio/webm"];

/** enough for text on a screen to stay sharp, and no more: 1080p is about 3 Mbit/s */
export const videoBits = (w: number, h: number) => Math.round(Math.min(8_000_000, Math.max(2_500_000, w * h * 1.5)));

/** one track out of the person's voice and the computer's sound */
function mix(streams: MediaStream[]): { tracks: MediaStreamTrack[]; close(): void } {
  if (streams.length < 2) return { tracks: streams.flatMap((s) => s.getAudioTracks()), close() {} };
  const ctx = new AudioContext();
  const out = ctx.createMediaStreamDestination();
  for (const s of streams) ctx.createMediaStreamSource(s).connect(out);
  void ctx.resume().catch(() => {});
  return { tracks: out.stream.getAudioTracks(), close: () => void ctx.close().catch(() => {}) };
}

/** One video track, even with a camera. A plain screen needs no canvas. */
function compose(screen: HTMLVideoElement, cut: Rect | null, camera: HTMLVideoElement | null, placement?: TakeInputs["camera"]) {
  const source = cut ?? { x: 0, y: 0, w: screen.videoWidth, h: screen.videoHeight };
  const layout = camera && placement && videoLayout(source.w, source.h, camera.videoWidth, camera.videoHeight, placement.position, placement.size);
  const width = Math.max(2, Math.round(layout?.width ?? source.w));
  const height = Math.max(2, Math.round(layout?.height ?? source.h));
  if (!camera && !cut) return { width, height, frame: screen, stream: screen.srcObject as MediaStream, close() {} };

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const dest = layout ? layout.screen : { x: 0, y: 0, w: width, h: height };
  function draw() {
    ctx.drawImage(screen, source.x, source.y, source.w, source.h, dest.x, dest.y, dest.w, dest.h);
    if (camera && layout) {
      const { x, y, w, h } = layout.camera;
      ctx.drawImage(camera, x, y, w, h);
    }
  }
  const stream = canvas.captureStream(30);
  draw();
  // A still desktop may deliver no callbacks. Draw on either input, at most once per display frame.
  let painted = -1;
  const cancel = [screen, ...(camera ? [camera] : [])].map((video) => {
    const paint = (now: number) => {
      if (!document.hidden && painted !== now) {
        draw();
        painted = now;
      }
      id = video.requestVideoFrameCallback(paint);
    };
    let id = video.requestVideoFrameCallback(paint);
    return () => video.cancelVideoFrameCallback(id);
  });
  // Browsers can suspend presentation callbacks when the shared content is in another tab.
  // A hidden page's own timers are held to one a second: this one ticks in a worker.
  let ticker: Worker | undefined;
  const visibility = () => {
    ticker?.terminate();
    ticker = undefined;
    if (!document.hidden) return;
    ticker = new Worker(new URL("./tickWorker.ts", import.meta.url), { type: "module" });
    ticker.onmessage = draw;
  };
  document.addEventListener("visibilitychange", visibility);
  visibility();
  return {
    width, height, frame: canvas, stream,
    close() {
      document.removeEventListener("visibilitychange", visibility);
      ticker?.terminate();
      cancel.forEach((stop) => stop());
      stream.getTracks().forEach((track) => track.stop());
    },
  };
}

/** Take ownership of the camera's preview at once. Every phase can be called off, a permission prompt included. */
export function startTake(opts: TakeOptions): Take {
  const { camera, kind } = opts;
  const tracks = new Set<MediaStreamTrack>();
  const players: HTMLVideoElement[] = [];
  const meters: Partial<Record<"me" | "others", Meter>> = {};
  const abort = new AbortController();
  const { signal } = abort;
  let phase: TakePhase = "choosing";
  let output: ReturnType<typeof compose> | undefined;
  let sound: ReturnType<typeof mix> | undefined;
  let recorder: MediaRecorder | undefined;
  /** the recording has begun at least once: only then is there something to keep */
  let begun = false;
  let keep = false;
  let again = false;
  let elapsed = 0;
  let since = 0;
  let pausedAt: number | null = null;
  let count = 0;
  let skipCount = () => {};
  /** ends a round that has no encoder to stop (a meeting whose sound isn't kept) */
  let endRound = () => {};
  const duration = () => (begun ? (pausedAt ?? performance.now()) - since : 0);

  function togglePause() {
    if (signal.aborted || (phase !== "recording" && phase !== "paused")) return;
    if (pausedAt === null) {
      recorder?.pause();
      pausedAt = performance.now();
      phase = "paused";
    } else {
      recorder?.resume();
      since += performance.now() - pausedAt;
      pausedAt = null;
      phase = "recording";
    }
  }

  function endRecorder() {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    else endRound();
  }

  function restart() {
    if (signal.aborted || (phase !== "recording" && phase !== "paused")) return;
    again = true;
    endRecorder();
  }

  function finish(save: boolean) {
    if (signal.aborted) return;
    keep = save && begun;
    again = false;
    elapsed = duration();
    phase = "saving";
    abort.abort();
    endRecorder();
    output?.close();
    sound?.close();
    meters.me?.close();
    meters.others?.close();
    tracks.forEach((t) => t.stop());
    players.forEach((v) => (v.srcObject = null));
  }

  /** every device opened is held here, so that one place lets them all go */
  function own(track: MediaStreamTrack, onEnd: () => void) {
    if (signal.aborted) return track.stop();
    tracks.add(track);
    if (track.readyState === "ended") onEnd();
    else track.addEventListener("ended", onEnd, { once: true, signal });
  }
  const live = (stream: MediaStream | null) => !!stream?.getAudioTracks().some((t) => t.readyState === "live");

  async function play(track: MediaStreamTrack) {
    const video = document.createElement("video");
    players.push(video);
    video.muted = true;
    video.playsInline = true;
    video.srcObject = new MediaStream([track]);
    await video.play();
    if (!video.videoWidth || !video.videoHeight) throw new Error("A video source has no picture.");
    return video;
  }

  async function countDown() {
    phase = "counting";
    for (count = opts.countdown; count > 0; count--) {
      await new Promise<void>((resolve) => {
        const t = window.setTimeout(resolve, 1000);
        skipCount = () => (window.clearTimeout(t), (count = 1), resolve());
        signal.addEventListener("abort", () => (window.clearTimeout(t), resolve()), { once: true });
      });
      signal.throwIfAborted();
    }
    skipCount = () => {};
  }

  /** the shared screen, and the computer's sound where the person shared that too */
  async function share(): Promise<{ picture: MediaStreamTrack | null; others: MediaStream | null }> {
    const wanted = {
      // a 6K screen is more than an encoder keeps up with: 2560 on its long side holds its text, and every frame
      video: { frameRate: { ideal: 30, max: 30 }, width: { max: 2560 }, height: { max: 2560 } },
      // a call's voices are recorded as they are played, not as an echo to be cancelled
      audio: opts.sound ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false,
      systemAudio: opts.sound ? "include" : "exclude",
      monitorTypeSurfaces: "include",
      surfaceSwitching: "include",
    };
    // the desktop shell's browser draws its picker inside the window that asks: a narrow one grows first, and is
    // given back only once the picker has gone, answered or not
    await opts.room?.("picker");
    let screen: MediaStream;
    try {
      signal.throwIfAborted();
      screen = await navigator.mediaDevices.getDisplayMedia(wanted as DisplayMediaStreamOptions);
    } catch (e) {
      await opts.room?.(null);
      throw e;
    }
    if (signal.aborted || !opts.area) await opts.room?.(null);
    const heard = screen.getAudioTracks();
    const others = heard.length ? new MediaStream(heard) : null;
    const picture = screen.getVideoTracks()[0] ?? null;
    if (kind === "video") {
      if (picture) own(picture, () => finish(true));
      // the picture goes on without it
      heard.forEach((t) => own(t, () => opts.onSaid("The computer's sound stopped.")));
    } else {
      // a meeting looks at nothing: the picture is let go before anything is kept
      picture?.stop();
      heard.forEach((t) => own(t, () => lostVoice("The computer's sound stopped.", () => live(mine))));
    }
    if (opts.sound && !others) opts.onSaid("The computer's sound wasn't shared: switch on “share audio” in the picker to have it.");
    return { picture, others };
  }

  let mine: MediaStream | null = null;
  let others: MediaStream | null = null;
  /** a meeting goes on while anyone can still be heard; a video ends with what it has */
  function lostVoice(text: string, stillHeard: () => boolean) {
    if (kind === "audio" && stillHeard()) return opts.onSaid(`${text} Still listening to the rest.`);
    opts.onSaid(`${text} Recording stopped.`);
    finish(true);
  }

  async function run(): Promise<TakeResult | null> {
    if (camera) own(camera.track, () => (opts.onSaid("Camera disconnected. Recording stopped."), finish(true)));
    // asked first: the browser answers it only straight after a press
    const shared = kind === "video" || opts.sound ? await share() : { picture: null, others: null };
    signal.throwIfAborted();
    others = shared.others;
    if (kind === "video" && !shared.picture) throw new Error("Choose a screen, a window or a tab to record.");
    if (opts.mic) {
      const voice = await openOne("mic", loadChoice().mic);
      if (!voice.track) throw new Error(voice.state.message ?? "The microphone didn't open. Allow it for Foundation, or switch the microphone off and record without it.");
      own(voice.track, () => lostVoice("Microphone disconnected.", () => live(others)));
      mine = new MediaStream([voice.track]);
    }
    signal.throwIfAborted();
    if (kind === "audio" && !mine && !others) throw new Error("There is nothing to listen to. Switch on the microphone or the computer's sound.");
    if (mine) meters.me = audioMeter(mine) ?? undefined;
    if (others) meters.others = audioMeter(others) ?? undefined;

    const [video, room] = await Promise.all([shared.picture ? play(shared.picture) : null, camera && kind === "video" ? play(camera.track) : null]);
    signal.throwIfAborted();
    let cut: Rect | null = null;
    if (video && opts.area) {
      phase = "area";
      // the picker takes a moment to leave the screen it stood on
      await new Promise((r) => setTimeout(r, 250));
      signal.throwIfAborted();
      const pulled = opts.area(video);
      await opts.room?.("area");
      cut = await pulled;
      await opts.room?.(null);
      if (!cut) return finish(false), null;
      signal.throwIfAborted();
    }
    if (video) output = compose(video, cut, room, camera);
    if (kind === "video" || opts.keepSound) sound = mix([mine, others].filter((s): s is MediaStream => !!s));
    const mime = (kind === "video" ? VIDEO_MIMES : AUDIO_MIMES).find((m) => MediaRecorder.isTypeSupported(m));
    const encoded = [...(output?.stream.getVideoTracks() ?? []), ...(sound?.tracks ?? [])];

    let chunks: Blob[] = [];
    let at = Date.now();
    let thumb: Promise<Blob | null> = Promise.resolve(null);
    do {
      again = false;
      begun = false;
      if (kind === "video") await countDown();
      chunks = [];
      const round = new Promise<void>((resolve, reject) => {
        endRound = resolve;
        recorder = undefined;
        if (!encoded.length) return;
        const rec = new MediaRecorder(new MediaStream(encoded), {
          ...(mime ? { mimeType: mime } : {}),
          audioBitsPerSecond: 96_000,
          ...(output ? { videoBitsPerSecond: videoBits(output.width, output.height) } : {}),
        });
        rec.ondataavailable = (e) => void (e.data.size && chunks.push(e.data));
        rec.onerror = () => reject(new Error("The encoder stopped unexpectedly."));
        rec.onstop = () => resolve();
        rec.start(1000);
        recorder = rec;
      });
      if (output) {
        // now, so there always is one; and a moment in, when a still screen has surely been drawn
        const { frame } = output;
        const first = (thumb = thumbnail(frame, 640).catch(() => null));
        window.setTimeout(() => {
          if (begun && !signal.aborted) thumb = thumbnail(frame, 640).then((t) => t ?? first, () => first);
        }, 700);
      }
      at = Date.now();
      since = performance.now();
      pausedAt = null;
      begun = true;
      phase = "recording";
      opts.onBegin?.({ me: mine, others });
      await round;
    } while (again);

    finish(true);
    if (!keep) return null;
    if (encoded.length && !chunks.length) throw new Error("Nothing was recorded.");
    const type = kind === "video" ? "video/webm" : "audio/webm";
    return {
      blob: encoded.length ? await withWebmDuration(new Blob(chunks, { type }), elapsed) : null,
      thumb: await thumb,
      width: output?.width ?? 0,
      height: output?.height ?? 0,
      ms: elapsed,
      at,
      label: shared.picture?.label ?? "",
      rect: cut ?? { x: 0, y: 0, w: video?.videoWidth ?? output?.width ?? 0, h: video?.videoHeight ?? output?.height ?? 0 },
      area: !!cut,
      ...(camera && kind === "video" ? { camera: camera.position } : {}),
    };
  }

  // a picker can be answered long after it was called off: own() stops a late grant
  const cancelled = new Promise<null>((resolve) => signal.addEventListener("abort", () => !begun && resolve(null), { once: true }));
  const done = Promise.race([run(), cancelled]).finally(() => finish(false));
  return {
    stop: () => finish(true),
    discard: () => finish(false),
    restart,
    togglePause,
    skip: () => skipCount(),
    status: () => ({ phase, ms: phase === "saving" ? elapsed : duration(), count }),
    level: (who) => (phase === "recording" ? (meters[who]?.level() ?? 0) : 0),
    done,
  };
}

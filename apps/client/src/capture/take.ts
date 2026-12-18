/**
 * Taking a capture: from a pick on a grabbed screen to a clip on the clipboard.
 *
 * Two ways to get a screen to pick from. In Foundation's desktop app the shell grabs it and opens
 * the stage window over it (captureWindow.tsx). In a page by itself, the browser's own "choose
 * what to share" asks the person, one frame of the answer is kept, and the same stage is drawn
 * over the page (ClipBoard.tsx). Either way the pick ends here.
 */
import { clipFileName, clipId, sourceOf, type Clip, type FrameInfo, type PickMode, type Rect, type ScreenWindow } from "./clip";
import { openOne } from "../lib/media";
import { videoLayout, type InsetSize, type Position } from "./videoLayout";
import { crop, thumbnail } from "./marks";
import { addClip, getClips } from "./store";
import { withWebmDuration } from "../utils/webmDuration";

export interface Pick {
  mode: PickMode;
  rect: Rect;
  win?: ScreenWindow | null;
}

const salt = () => Math.random().toString(36).slice(2, 8);
const names = () => getClips().map((c) => c.name);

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
    const label = stream.getVideoTracks()[0]?.label ?? "";
    const surface = { x: 0, y: 0, w: frame.width, h: frame.height, title: label, app: "" };
    return { frame, info: { id: Date.now(), kind: "image", width: frame.width, height: frame.height, x: 0, y: 0, scale: window.devicePixelRatio || 1, windows: [], front: label ? surface : null } };
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

// ---------------------------------------------------------------- video

export interface Recording {
  /** stop and keep it */
  stop(): void;
  /** stop and throw it away */
  discard(): void;
  togglePause(): void;
  status(): { phase: "starting" | "recording" | "paused" | "saving"; ms: number };
  /** the clip on the clipboard, or null if it was thrown away */
  done: Promise<Clip | null>;
}

const VIDEO_MIMES = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];

export interface VideoInputs {
  mic: boolean;
  camera?: { track: MediaStreamTrack; position: Position; size: InsetSize };
}

interface VideoOptions extends VideoInputs {
  info?: FrameInfo;
  pick?: Pick;
  beforeShare?: () => Promise<void>;
  onLost: (name: string) => void;
}

/** One video track, even with a camera. A plain screen needs no canvas. */
function compose(screen: HTMLVideoElement, cut: Rect | null, camera: HTMLVideoElement | null, placement?: VideoInputs["camera"]) {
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
  let timer: number | undefined;
  const visibility = () => {
    window.clearInterval(timer);
    if (document.hidden) timer = window.setInterval(draw, 1000 / 30);
  };
  document.addEventListener("visibilitychange", visibility);
  visibility();
  return {
    width, height, frame: canvas, stream,
    close() {
      document.removeEventListener("visibilitychange", visibility);
      window.clearInterval(timer);
      cancel.forEach((stop) => stop());
      stream.getTracks().forEach((track) => track.stop());
    },
  };
}

/** Take ownership of the preview immediately. Cancel also works while a permission prompt is open. */
export function recordVideo(opts: VideoOptions): Recording {
  const { camera, info, pick } = opts;
  const tracks = new Set<MediaStreamTrack>();
  const players: HTMLVideoElement[] = [];
  const abort = new AbortController();
  const { signal } = abort;
  let output: ReturnType<typeof compose> | undefined;
  let recorder: MediaRecorder | undefined;
  let keep = false;
  let elapsed = 0;
  let since = 0;
  let pausedAt: number | null = null;
  const duration = () => (pausedAt ?? performance.now()) - since;

  function togglePause() {
    if (!recorder || signal.aborted) return;
    if (recorder.state === "recording") {
      recorder.pause();
      pausedAt = performance.now();
    } else if (recorder.state === "paused" && pausedAt !== null) {
      recorder.resume();
      since += performance.now() - pausedAt;
      pausedAt = null;
    }
  }

  const status: Recording["status"] = () => {
    if (signal.aborted) return { phase: "saving", ms: elapsed };
    if (!recorder) return { phase: "starting", ms: 0 };
    return { phase: pausedAt === null ? "recording" : "paused", ms: duration() };
  };

  function finish(save: boolean) {
    if (signal.aborted) return;
    keep = save && !!recorder;
    elapsed = duration();
    abort.abort();
    if (recorder && recorder.state !== "inactive") recorder.stop();
    output?.close();
    tracks.forEach((t) => t.stop());
    players.forEach((v) => { v.srcObject = null; });
  }

  function own(track: MediaStreamTrack, name: string) {
    if (signal.aborted) return track.stop();
    tracks.add(track);
    const ended = () => {
      if (name !== "Screen") opts.onLost(name);
      finish(true);
    };
    if (track.readyState === "ended") ended();
    else track.addEventListener("ended", ended, { once: true, signal });
  }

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

  async function run() {
    if (camera) own(camera.track, "Camera");
    if (opts.beforeShare) await opts.beforeShare();
    signal.throwIfAborted();
    const screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
    screen.getTracks().forEach((t) => own(t, "Screen"));
    signal.throwIfAborted();
    const track = screen.getVideoTracks()[0];
    if (!track) throw new Error("Choose a screen or window to record.");
    const audio: MediaStreamTrack[] = [];
    if (opts.mic) {
      const voice = await openOne("mic");
      if (!voice.track) throw new Error(voice.state.message ?? "Microphone unavailable. Try again with Voice off.");
      own(voice.track, "Microphone");
      audio.push(voice.track);
    }
    signal.throwIfAborted();
    const [video, room] = await Promise.all([play(track), camera ? play(camera.track) : null]);
    signal.throwIfAborted();
    const vw = video.videoWidth, vh = video.videoHeight;
    const region = pick?.mode === "region" ? pick.rect : null;
    if (region && (!info || Math.abs(vw / vh - info.width / info.height) >= 0.02 ||
        (track.getSettings().displaySurface && track.getSettings().displaySurface !== "monitor"))) {
      throw new Error("Choose the same screen as your region and try again.");
    }
    const cut = region && info ? {
      x: region.x * vw / info.width, y: region.y * vh / info.height,
      w: region.w * vw / info.width, h: region.h * vh / info.height,
    } : null;
    output = compose(video, cut, room, camera);
    const { width, height, frame, stream } = output;
    const thumb = thumbnail(frame).catch(() => undefined);
    const mime = VIDEO_MIMES.find((m) => MediaRecorder.isTypeSupported(m));
    const rec = new MediaRecorder(new MediaStream([...stream.getVideoTracks(), ...audio]), {
      ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 6_000_000,
    });
    const chunks: Blob[] = [];
    const stopped = new Promise<void>((resolve, reject) => {
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onerror = () => reject(new Error("The video encoder stopped unexpectedly."));
      rec.onstop = () => resolve();
    });
    since = performance.now();
    rec.start(1000);
    recorder = rec;
    await stopped;
    finish(true);
    if (!keep) return null;
    if (!chunks.length) throw new Error("No video frames were recorded.");
    const blob = await withWebmDuration(new Blob(chunks, { type: "video/webm" }), elapsed);
    const at = Date.now();
    const rect = region ?? { x: 0, y: 0, w: vw, h: vh };
    const from: FrameInfo = info ?? { id: at, kind: "video", width: vw, height: vh, x: 0, y: 0, scale: window.devicePixelRatio || 1, windows: [], front: null };
    const shown = region ? undefined : { ...rect, title: track.label, app: "" };
    const clip: Clip = {
      id: clipId(at, salt()), kind: "video", at, width, height, name: clipFileName(at, "video", names()),
      source: sourceOf(from, region ? "region" : pick?.mode === "window" ? "window" : "screen", rect, shown),
      note: "", marks: [], ms: elapsed,
      ...(camera ? { camera: camera.position } : {}),
    };
    await addClip(clip, { video: blob, thumb: await thumb });
    return clip;
  }

  // A dismissed picker can resolve well after the window closes. own() stops any late grant.
  const cancelled = new Promise<null>((resolve) => {
    signal.addEventListener("abort", () => { if (!recorder) resolve(null); }, { once: true });
  });
  const done = Promise.race([run(), cancelled]).finally(() => finish(false));
  return { stop: () => finish(true), discard: () => finish(false), togglePause, status, done };
}

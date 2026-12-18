/**
 * Taking a capture: from a pick on a grabbed screen to a clip on the clipboard.
 *
 * Two ways to get a screen to pick from. In Foundation's desktop app the shell grabs it and opens
 * the stage window over it (captureWindow.tsx). In a page by itself, the browser's own "choose
 * what to share" asks the person, one frame of the answer is kept, and the same stage is drawn
 * over the page (ClipBoard.tsx). Either way the pick ends here.
 */
import { clipFileName, clipId, sourceOf, type Clip, type FrameInfo, type PickMode, type Rect, type ScreenWindow } from "./clip";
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
  /** the clip on the clipboard, or null if it was thrown away */
  done: Promise<Clip | null>;
}

const VIDEO_MIMES = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];

/**
 * Record the screen, from the browser's own picker, until Stop. With `cropTo` (a region picked on
 * the shell's stage) only that part of the screen is kept, when what the person chose in the
 * picker is that same screen; anything else is recorded whole.
 */
export async function recordVideo(opts: { info?: FrameInfo; pick?: Pick; mic: boolean; onStart?: () => void }): Promise<Recording> {
  const screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
  const voice = opts.mic ? await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null) : null;
  const track = screen.getVideoTracks()[0];
  const video = document.createElement("video");
  video.srcObject = screen;
  video.muted = true;
  await video.play();
  const [vw, vh] = [video.videoWidth, video.videoHeight];

  // a region is cut out by drawing each frame of the screen into a canvas the size of the region
  const { info, pick } = opts;
  const sameScreen = !!info && Math.abs(vw / vh - info.width / info.height) < 0.02;
  const cut = pick && info && pick.mode === "region" && sameScreen ? pick.rect : null;
  let out: MediaStream = screen;
  let stopDrawing = () => {};
  let [width, height] = [vw, vh];
  if (cut && info) {
    const k = vw / info.width;
    const canvas = document.createElement("canvas");
    canvas.width = width = Math.max(2, Math.round(cut.w * k));
    canvas.height = height = Math.max(2, Math.round(cut.h * k));
    const ctx = canvas.getContext("2d")!;
    let live = true;
    const draw = () => {
      if (!live) return;
      ctx.drawImage(video, cut.x * k, cut.y * k, cut.w * k, cut.h * k, 0, 0, canvas.width, canvas.height);
      video.requestVideoFrameCallback(draw);
    };
    draw();
    stopDrawing = () => (live = false);
    out = canvas.captureStream(30);
  }
  const stream = new MediaStream([...out.getVideoTracks(), ...(voice?.getAudioTracks() ?? [])]);
  const mime = VIDEO_MIMES.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const started = performance.now();
  const first = await createImageBitmap(video).catch(() => null);
  let keep = true;

  const done = new Promise<Clip | null>((resolve, reject) => {
    rec.onstop = async () => {
      stopDrawing();
      [...screen.getTracks(), ...(voice?.getTracks() ?? [])].forEach((t) => t.stop());
      if (!keep || !chunks.length) return resolve(null);
      try {
        const ms = performance.now() - started;
        const blob = await withWebmDuration(new Blob(chunks, { type: "video/webm" }), ms);
        const at = Date.now();
        const rect = cut ?? { x: 0, y: 0, w: info?.width ?? width, h: info?.height ?? height };
        const from: FrameInfo = info ?? { id: at, kind: "video", width, height, x: 0, y: 0, scale: window.devicePixelRatio || 1, windows: [], front: null };
        const shown = cut ? undefined : { ...rect, title: track.label, app: "" };
        const clip: Clip = {
          id: clipId(at, salt()),
          kind: "video",
          at,
          width,
          height,
          name: clipFileName(at, "video", names()),
          source: sourceOf(from, cut ? "region" : pick?.mode === "window" ? "window" : "screen", rect, shown),
          note: "",
          marks: [],
          ms,
        };
        const thumb = first ? await thumbnail(cut ? await createImageBitmap(first, cut.x * (vw / from.width), cut.y * (vw / from.width), width, height) : first) : undefined;
        await addClip(clip, { video: blob, ...(thumb ? { thumb } : {}) });
        resolve(clip);
      } catch (e) {
        reject(e);
      }
    };
  });
  const end = (kept: boolean) => {
    keep = kept;
    if (rec.state !== "inactive") rec.stop();
  };
  // the browser's own "Stop sharing" ends it too, and keeps what was recorded
  track.addEventListener("ended", () => end(true));
  rec.start(1000);
  opts.onStart?.();
  return { stop: () => end(true), discard: () => end(false), done };
}

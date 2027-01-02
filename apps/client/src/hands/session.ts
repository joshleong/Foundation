/** Hands on or off: the camera, the tracker and the grid put together, one at a time in a window. */
import { loadChoice, openOne } from "../lib/media";
import { HandControl } from "./control";
import type { Reading } from "./gesture";
import { openTracker } from "./tracker";
import type { FromTracker, ToTracker } from "./tracker.worker";

export type HandsState =
  | { state: "off"; message?: string }
  /** `track`: the camera is on, and the tracker still loading */
  | { state: "starting"; track?: MediaStreamTrack }
  | { state: "on"; track: MediaStreamTrack };

/** wide enough for a hand across a room's desk; more only costs time */
const SEEN_W = 512;

let now: HandsState = { state: "off" };
const subs = new Set<() => void>();
const readers = new Set<(r: Reading) => void>();
let end: (() => void) | null = null;
let turn = 0;

function set(s: HandsState) {
  now = s;
  for (const f of subs) f();
}
export const handsNow = () => now;
export const onHands = (f: () => void) => (subs.add(f), () => void subs.delete(f));
/** every picture's reading, for the cursors (no render) */
export const onReading = (f: (r: Reading) => void) => (readers.add(f), () => void readers.delete(f));

export function stopHands(message?: string) {
  turn++;
  end?.();
  end = null;
  if (now.state !== "off" || message) set({ state: "off", message });
}

/** a person asked for hand control (⌘K): the camera opens for this, and closes with it */
export async function startHands(): Promise<void> {
  if (now.state !== "off") return;
  const mine = ++turn;
  set({ state: "starting" });
  // the tracker loads while the camera opens
  const worker = openTracker();
  const control = new HandControl();
  const video = document.createElement("video");
  let track: MediaStreamTrack | undefined;
  let ready = false;
  let busy = false;
  let frame = 0;
  const hide = () => document.hidden && stopHands();
  const gone = () => stopHands("The camera stopped.");
  end = () => {
    cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange", hide);
    track?.removeEventListener("ended", gone);
    worker.terminate();
    control.stop();
    track?.stop();
    video.srcObject = null;
    for (const f of readers) f({ cursors: [], move: { kind: "none" } });
  };
  worker.onmessage = ({ data }: MessageEvent<FromTracker>) => {
    if (mine !== turn) return;
    if ("failed" in data) return stopHands(`Hands couldn't start: ${data.failed}`);
    if ("ready" in data) {
      ready = true;
      if (track) set({ state: "on", track });
      return;
    }
    busy = false;
    const r = control.frame(data.hands, data.t);
    for (const f of readers) f(r);
  };
  worker.onerror = (e) => stopHands(`Hands couldn't start: ${e.message || "the tracker didn't load"}`);

  const opened = await openOne("cam", loadChoice().cam, false, true);
  if (mine !== turn) return opened.track?.stop();
  if (!opened.track) return stopHands(opened.state.message ?? "The camera didn't start.");
  track = opened.track;
  video.muted = true;
  video.playsInline = true;
  video.srcObject = new MediaStream([track]);
  document.addEventListener("visibilitychange", hide);
  track.addEventListener("ended", gone);
  set({ state: ready ? "on" : "starting", track });

  // one picture at a time: a slow machine sees fewer, never late ones
  let last = -1;
  const look = () => {
    frame = requestAnimationFrame(look);
    if (!ready || busy || video.readyState < 2 || video.currentTime === last) return;
    last = video.currentTime;
    busy = true;
    const t = performance.now();
    void createImageBitmap(video, { resizeWidth: SEEN_W, resizeHeight: Math.round((SEEN_W * video.videoHeight) / video.videoWidth) }).then(
      (picture) => (mine === turn ? worker.postMessage({ frame: picture, t } satisfies ToTracker, [picture]) : picture.close()),
      () => (busy = false),
    );
  };
  await video.play().catch(() => {});
  if (mine === turn) look();
}

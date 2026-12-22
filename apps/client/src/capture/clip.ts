/**
 * A clip: one capture on the visual clipboard (docs/capture.md).
 *
 * The shape, and everything about it that is arithmetic: its names, where a pick lands on a
 * grabbed screen, what its notes file says. No browser, no shell: the store (store.ts), the stage
 * (Stage.tsx) and the board (ClipBoard.tsx) all read this one description.
 */

import { positions, type Position } from "./videoLayout";

export type ClipKind = "image" | "video";
/** how the capture was picked: a pulled rectangle, a window, or the whole screen */
export type PickMode = "region" | "window" | "screen";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** a window on a grabbed screen, in the grab's pixels (the shell's `Win`) */
export interface ScreenWindow extends Rect {
  title: string;
  app: string;
}

/** what the shell says about a grabbed screen (the shell's `FrameInfo`) */
export interface FrameInfo {
  id: number;
  kind: ClipKind;
  width: number;
  height: number;
  x: number;
  y: number;
  scale: number;
  windows: ScreenWindow[];
  front: ScreenWindow | null;
}

/** where a clip came from: kept with it, written into its notes file, shown under it */
export interface ClipSource {
  mode: PickMode;
  /** the window it shows, or the one that had the keyboard */
  title?: string;
  app?: string;
  /** the pick on its screen, in that screen's pixels, and the screen's place on the desktop */
  rect: Rect;
  screen: Rect;
  scale: number;
}

export const MARK_TOOLS = ["pen", "arrow", "box", "text"] as const;
export type MarkTool = (typeof MARK_TOOLS)[number];
/** the inks a mark can be drawn in: fixed colours that read on any screenshot, day or night (tokens.css) */
export const MARK_INKS = ["red", "yellow", "green", "blue", "white", "black"] as const;
export type MarkInk = (typeof MARK_INKS)[number];

/** one mark drawn over a capture, in the capture's own pixels */
export interface Mark {
  tool: MarkTool;
  ink: MarkInk;
  /** a pen's path; an arrow's tail and head; a box's two corners; a text's top-left */
  points: Array<[number, number]>;
  text?: string;
}

export interface Clip {
  id: string;
  kind: ClipKind;
  /** when it was taken, ms */
  at: number;
  width: number;
  height: number;
  /** its file in the Screenshots folder */
  name: string;
  source: ClipSource;
  note: string;
  marks: Mark[];
  /** a voice note recorded over it */
  voice?: { ms: number; mime: string };
  /** Camera placement only. Device IDs and labels never leave the picker. */
  camera?: Position;
  /** a video's length */
  ms?: number;
}

/** the parts of a clip the store keeps as bytes */
export type ClipPart = "original" | "image" | "thumb" | "voice" | "video";

/** what a drag inside the page carries to name its clip (drop.ts) */
export const CLIP_MIME = "application/x-foundation-clip";

/** more than this and it stops being a clipboard: the oldest leave it (their files in Screenshots stay) */
export const CLIP_MAX = 40;

const p2 = (n: number) => String(n).padStart(2, "0");

/** "20261217-143022-k3x9": sorts by time, safe as a folder's name */
export function clipId(at: number, salt: string): string {
  const d = new Date(at);
  const tail = salt.replace(/[^a-z0-9]/gi, "").slice(0, 6).toLowerCase() || "0";
  return `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}-${tail}`;
}

/** "Foundation 2026-12-17 143022.png": what the Screenshots folder shows; `taken` are names already used */
export function clipFileName(at: number, kind: ClipKind, taken: readonly string[] = []): string {
  const d = new Date(at);
  const stem = `Foundation ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  const ext = kind === "video" ? "webm" : "png";
  let name = `${stem}.${ext}`;
  for (let n = 2; taken.includes(name); n++) name = `${stem} (${n}).${ext}`;
  return name;
}

/** a pulled rectangle from two corners, whole pixels, held inside `w` × `h` */
export function rectOf(ax: number, ay: number, bx: number, by: number, w: number, h: number): Rect {
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, Math.round(v)));
  const x0 = clamp(Math.min(ax, bx), w);
  const y0 = clamp(Math.min(ay, by), h);
  const x1 = clamp(Math.max(ax, bx), w);
  const y1 = clamp(Math.max(ay, by), h);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** a pull smaller than this was a click, not a region */
export const MIN_PICK = 6;

/** the front-most window under a point (windows come front first) */
export function windowAt(windows: readonly ScreenWindow[], x: number, y: number): ScreenWindow | null {
  return windows.find((w) => x >= w.x && y >= w.y && x < w.x + w.w && y < w.y + w.h) ?? null;
}

/** the window a pick is of: the front-most one that holds the pick's centre */
export function windowOf(info: Pick<FrameInfo, "windows" | "front">, rect: Rect): ScreenWindow | null {
  return windowAt(info.windows, rect.x + rect.w / 2, rect.y + rect.h / 2) ?? info.front;
}

/** what a clip remembers about a pick on a grabbed screen */
export function sourceOf(info: FrameInfo, mode: PickMode, rect: Rect, win?: ScreenWindow | null): ClipSource {
  const of = mode === "window" ? win : mode === "screen" ? info.front : windowOf(info, rect);
  return {
    mode,
    ...(of?.title ? { title: of.title } : {}),
    ...(of?.app ? { app: of.app } : {}),
    rect,
    screen: { x: info.x, y: info.y, w: info.width, h: info.height },
    scale: info.scale,
  };
}

/** "1:07" */
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${p2(s % 60)}`;
}

/** one line under a clip: what it shows and how big */
export function clipLine(clip: Clip): string {
  const what = clip.source.title || (clip.source.mode === "screen" ? "Whole screen" : clip.source.mode === "window" ? "A window" : "A region");
  return clip.kind === "video" ? `${what}${clip.camera ? " + camera" : ""} · ${clock(clip.ms ?? 0)}` : `${what} · ${clip.width} × ${clip.height}`;
}

/**
 * The notes file that travels with a clip when it's dragged out: the person's words first, then
 * what the capture is, so whatever it's dropped into (a chat with a model, a ticket) can read both.
 */
export function notesMarkdown(clip: Clip): string {
  const s = clip.source;
  const when = new Date(clip.at);
  const stamp = `${when.getFullYear()}-${p2(when.getMonth() + 1)}-${p2(when.getDate())} ${p2(when.getHours())}:${p2(when.getMinutes())}:${p2(when.getSeconds())}`;
  const facts = [
    `- File: ${clip.name}`,
    `- Taken: ${stamp}`,
    `- ${clip.kind === "video" ? "Video" : "Picture"}: ${clip.width} × ${clip.height} px${clip.kind === "video" ? `, ${clock(clip.ms ?? 0)}` : ""}`,
    `- Picked: ${s.mode === "screen" ? "the whole screen" : s.mode === "window" ? "a window" : "a region"} at ${s.rect.x}, ${s.rect.y} on a ${s.screen.w} × ${s.screen.h} screen (scale ${s.scale})`,
    ...(clip.camera ? [`- Camera: ${positions[clip.camera]}`] : []),
    ...(s.title ? [`- Window: ${s.title}`] : []),
    ...(s.app ? [`- App: ${s.app}`] : []),
    ...(clip.marks.length ? [`- Marked up: ${clip.marks.length} mark${clip.marks.length === 1 ? "" : "s"}`] : []),
    ...(clip.voice ? [`- Voice note: voice.webm, ${clock(clip.voice.ms)}`] : []),
  ];
  const texts = clip.marks.filter((m) => m.tool === "text" && m.text?.trim()).map((m) => `- "${m.text!.trim()}"`);
  return [
    `# ${clip.name}`,
    ...(clip.note.trim() ? ["", clip.note.trim()] : []),
    ...(texts.length ? ["", "Written on it:", ...texts] : []),
    "",
    "## About this capture",
    ...facts,
    "",
  ].join("\n");
}

const isRect = (v: unknown): v is Rect => {
  const r = v as Rect | null;
  return !!r && [r.x, r.y, r.w, r.h].every((n) => typeof n === "number" && Number.isFinite(n));
};

const isMark = (v: unknown): v is Mark => {
  const m = v as Mark | null;
  return (
    !!m &&
    (MARK_TOOLS as readonly string[]).includes(m.tool) &&
    (MARK_INKS as readonly string[]).includes(m.ink) &&
    Array.isArray(m.points) &&
    m.points.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Number.isFinite(n)))
  );
};

/** a stored clip read back as untrusted: a whole clip, or nothing */
export function parseClip(v: unknown): Clip | null {
  const c = v as Clip | null;
  if (!c || typeof c !== "object") return null;
  if (typeof c.id !== "string" || !/^[A-Za-z0-9-]{1,64}$/.test(c.id)) return null;
  if (c.kind !== "image" && c.kind !== "video") return null;
  if (typeof c.at !== "number" || typeof c.name !== "string" || typeof c.width !== "number" || typeof c.height !== "number") return null;
  const s = c.source;
  if (!s || !isRect(s.rect) || !isRect(s.screen) || !["region", "window", "screen"].includes(s.mode)) return null;
  return {
    id: c.id,
    kind: c.kind,
    at: c.at,
    width: c.width,
    height: c.height,
    name: c.name,
    source: { mode: s.mode, ...(typeof s.title === "string" ? { title: s.title } : {}), ...(typeof s.app === "string" ? { app: s.app } : {}), rect: s.rect, screen: s.screen, scale: typeof s.scale === "number" ? s.scale : 1 },
    note: typeof c.note === "string" ? c.note : "",
    marks: Array.isArray(c.marks) ? c.marks.filter(isMark) : [],
    ...(c.voice && typeof c.voice.ms === "number" ? { voice: { ms: c.voice.ms, mime: String(c.voice.mime ?? "audio/webm") } } : {}),
    ...(c.kind === "video" && typeof c.camera === "string" && Object.prototype.hasOwnProperty.call(positions, c.camera) ? { camera: c.camera } : {}),
    ...(typeof c.ms === "number" ? { ms: c.ms } : {}),
  };
}

/** newest first, at most CLIP_MAX; the second list is what fell off the end */
export function heldClips(clips: readonly Clip[]): { kept: Clip[]; dropped: Clip[] } {
  const sorted = [...clips].sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1));
  return { kept: sorted.slice(0, CLIP_MAX), dropped: sorted.slice(CLIP_MAX) };
}

/**
 * Recorded loops: a page card can keep a short, silent recording of itself, and plays that at rest in place of
 * running the page (PanelDoc.loop). An uploaded video can be a loop too (MediaDoc `loop` with `still` and `bare`).
 * Both are files in this server's archive, and both keep one policy for what plays (apps/client/src/lib/loopPolicy.ts).
 *
 * The shape lives here once. Any device writes it, so it is read through `pageLoopFrom`.
 */

import type { MediaDoc, PanelDoc } from "./index.ts";

export interface PageLoop {
  /** the recording, an uploaded webm or mp4: `/files/<id>` */
  file: string;
  /** its first frame as a picture, shown before it plays and whenever it doesn't: `/files/<id>` */
  still?: string;
  /** the recording's own size in pixels, and how long it runs */
  w: number;
  h: number;
  seconds: number;
  /** when it was recorded (ms) */
  at: number;
}

/** the longest a loop runs and the most it weighs: past this it is a film, not something to leave playing */
export const LOOP_MAX_SECONDS = 60;
export const LOOP_MAX_BYTES = 12 * 1024 * 1024;

const FILE = /^\/files\/[\w.-]{1,120}$/;
const between = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

/** one of this server's own archived files, by address; anything else (another host, a blob) is not a loop's */
export const loopFileFrom = (v: unknown): string | undefined => (typeof v === "string" && FILE.test(v) ? v : undefined);

/** a page's loop read from untrusted data, rebuilt from the fields named here; null when it isn't one */
export function pageLoopFrom(v: unknown): PageLoop | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const file = loopFileFrom(r.file);
  const still = loopFileFrom(r.still);
  if (!file || !between(r.w, 1, 16_384) || !between(r.h, 1, 16_384) || !between(r.seconds, 0.1, LOOP_MAX_SECONDS) || !between(r.at, 0, 8.64e15)) return null;
  return { file, ...(still ? { still } : {}), w: r.w, h: r.h, seconds: r.seconds, at: r.at };
}

/** a video card that is a loop: silent, over and over, never a clip someone left with their voice in it */
export const isLoopCard = (o: Pick<MediaDoc, "media" | "muted" | "loop" | "note" | "embed" | "videoNote">): boolean =>
  o.media === "video" && o.loop === true && o.muted === true && !o.note && !o.embed && !o.videoNote;

/** a card with its loop's files (and a video card's still) renamed by `to`, which is given each file's id */
export function mapLoopFiles<T extends object>(card: T, to: (fileId: string) => string): T {
  const c = card as T & Partial<Pick<PanelDoc, "loop">> & Partial<Pick<MediaDoc, "still">>;
  const moved = (src: string) => `/files/${to(src.slice("/files/".length))}`;
  const loop = pageLoopFrom(c.loop);
  const still = loopFileFrom(c.still);
  if (!loop && !still) return card;
  return {
    ...card,
    ...(loop ? { loop: { ...loop, file: moved(loop.file), ...(loop.still ? { still: moved(loop.still) } : {}) } } : {}),
    ...(still ? { still: moved(still) } : {}),
  };
}

/** the ids of the files a card's loop (and a video card's still) names */
export function loopFileIds(card: object): string[] {
  const ids: string[] = [];
  mapLoopFiles(card, (id) => (ids.push(id), id));
  return ids;
}

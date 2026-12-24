/// <reference lib="webworker" />
/**
 * A picture cut out of its plain background, off the main thread (lib/pictureCut.ts; protocol picturecut.ts): decoding,
 * reading the pixels back, the cut and writing a PNG are a second or more for a large picture.
 */

import { CUT_MAX_SIDE, cutPicture, type CutFrom, type CutWhy } from "@foundation/protocol";

export interface CutAsk {
  id: number;
  blob: Blob;
  crop?: CutFrom["crop"];
  shadow: boolean;
  gaps?: boolean;
  /** places pressed, 0..1 of the picture (of its crop) */
  also: Array<{ x: number; y: number }>;
}
/** `part`: where the cut lies in the picture, 0..1 of it */
export type CutReply = { id: number } & ({ ok: true; png: Blob; w: number; h: number; part: { x: number; y: number; w: number; h: number } } | { ok: false; why: CutWhy | "unread" });

const post = (m: CutReply) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = async (e: MessageEvent<CutAsk>) => {
  const { id, blob, crop, shadow, gaps, also } = e.data;
  try {
    const bmp = await createImageBitmap(blob);
    const c = crop ?? { x: 0, y: 0, w: 1, h: 1 };
    const [sw, sh] = [Math.max(1, Math.round(bmp.width * c.w)), Math.max(1, Math.round(bmp.height * c.h))];
    const s = Math.min(1, CUT_MAX_SIDE / Math.max(sw, sh));
    const [w, h] = [Math.max(1, Math.round(sw * s)), Math.max(1, Math.round(sh * s))];
    const g = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
    if (!g) throw new Error("no 2d context");
    g.imageSmoothingQuality = "high";
    g.drawImage(bmp, Math.round(bmp.width * c.x), Math.round(bmp.height * c.y), sw, sh, 0, 0, w, h);
    bmp.close();
    const cut = cutPicture(g.getImageData(0, 0, w, h).data, w, h, { shadow, gaps, also: also.map((p) => [p.x * (w - 1), p.y * (h - 1)] as const) });
    if (!cut.ok) return post({ id, ok: false, why: cut.why });
    const out = new OffscreenCanvas(cut.width, cut.height);
    out.getContext("2d")!.putImageData(new ImageData(cut.data, cut.width, cut.height), 0, 0);
    const png = await out.convertToBlob({ type: "image/png" });
    post({ id, ok: true, png, w: cut.width, h: cut.height, part: { x: cut.box.x / w, y: cut.box.y / h, w: cut.box.w / w, h: cut.box.h / h } });
  } catch {
    post({ id, ok: false, why: "unread" });
  }
};

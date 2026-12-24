/**
 * The cut-out worker (cuttools.ts starts one for a picture and it ends with it): decoding, the cut and writing the PNG
 * are seconds of arithmetic for a large picture, and here they never hold up the grids. It reads the one file it is
 * handed and answers with bytes; it writes nothing.
 */

import { parentPort, workerData } from "node:worker_threads";
import { encode as encodePng } from "fast-png";
import { CUT_MAX_SIDE, cutPicture, type CutFrom, type CutOptions, type CutWhy } from "@foundation/protocol";
import { decodeSourceRgba, downscaleRgba, probeImageFile } from "./imagelod.ts";

export interface CutJob {
  path: string;
  crop?: CutFrom["crop"];
  shadow?: boolean;
  gaps?: boolean;
  /** places to clear as well, 0..1 of the picture (of its crop) */
  also?: Array<{ x: number; y: number }>;
}
export type CutAnswer = { png: Uint8Array; width: number; height: number; sure: number } | { why: CutWhy | "unread"; sure: number };

export async function cutFile(job: CutJob): Promise<CutAnswer> {
  const probe = await probeImageFile(job.path);
  const pic = probe && (await decodeSourceRgba(job.path, probe));
  if (!pic) return { why: "unread", sure: 0 };
  let { width: w, height: h } = pic;
  let data = new Uint8ClampedArray(pic.data.buffer as ArrayBuffer, pic.data.byteOffset, w * h * 4);
  if (job.crop) {
    const x = Math.min(w - 1, Math.round(job.crop.x * w));
    const y = Math.min(h - 1, Math.round(job.crop.y * h));
    const cw = Math.max(1, Math.min(w - x, Math.round(job.crop.w * w)));
    const ch = Math.max(1, Math.min(h - y, Math.round(job.crop.h * h)));
    const part = new Uint8ClampedArray(cw * ch * 4);
    for (let r = 0; r < ch; r++) part.set(data.subarray(((y + r) * w + x) * 4, ((y + r) * w + x + cw) * 4), r * cw * 4);
    [data, w, h] = [part, cw, ch];
  }
  const s = CUT_MAX_SIDE / Math.max(w, h);
  if (s < 1) {
    const [tw, th] = [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
    const small = downscaleRgba(new Uint8Array(data.buffer, data.byteOffset, data.length), w, h, tw, th, pic.hasAlpha);
    [data, w, h] = [new Uint8ClampedArray(small.buffer as ArrayBuffer, small.byteOffset, small.length), tw, th];
  }
  const opts: CutOptions = { shadow: job.shadow, gaps: job.gaps, also: job.also?.map((p) => [p.x * (w - 1), p.y * (h - 1)] as const) };
  const cut = cutPicture(data, w, h, opts);
  if (!cut.ok) return { why: cut.why, sure: cut.sure };
  return { png: encodePng({ width: cut.width, height: cut.height, data: cut.data, channels: 4, depth: 8 }), width: cut.width, height: cut.height, sure: cut.sure };
}

if (parentPort) parentPort.postMessage(await cutFile(workerData as CutJob));

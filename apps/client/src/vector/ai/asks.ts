/**
 * Asking Google's image model to change a drawing (server pictureai.ts), and putting what comes back in as a layer. An
 * ask goes on if the editor is shut: its answer still lands in the drawing, and says so. Each starts from a press.
 */
import { useSyncExternalStore } from "react";
import { type PictureAnswer, type PictureDo, type PictureReady, type PictureSize, type VectorArt, type VectorBox, type VectorNode, pictureFrame } from "@foundation/protocol";
import { api, uploadFile } from "../../lib/api";
import { toast } from "../../state/ui";
import { activeBoard } from "../../sync/board";
import { shapeId } from "../drawings";
import { asPng, bitmapOf } from "../paint/layer";
import { artCanvas } from "../svgOut";
import { areaBox, type Area, type Found } from "./area";
import { groupFor, layerFor, onSheet, type Subject } from "./place";
import { cutBack, maskOf, sent, type Cut } from "./subject";

export interface Job {
  id: string;
  card: string;
  what: PictureDo;
  /** what was asked, in the person's words or ours */
  says: string;
  from: number;
  state: "going" | "done" | "failed";
  error?: string;
  /** the layers it made, and what it put out of sight for them */
  made: string[];
  hid: string[];
  ask: Asked;
}
export interface Asked {
  what: PictureDo;
  says: string;
  subject: Subject | null;
  area?: Area;
  size: PictureSize;
  things?: string[];
  /** the words sent, where they aren't the person's */
  words?: string;
}

let jobs: Job[] = [];
const told = new Set<() => void>();
const set = (id: string, to: Partial<Job> | null) => {
  jobs = to ? jobs.map((j) => (j.id === id ? { ...j, ...to } : j)) : jobs.filter((j) => j.id !== id);
  told.forEach((f) => f());
};
export const useJobs = () => useSyncExternalStore((f) => (told.add(f), () => told.delete(f)), () => jobs);
export const dropJob = (id: string) => set(id, null);

export const askReady = (board: string) => api<PictureReady>(`/api/boards/${encodeURIComponent(board)}/pictures/ai`);

const base64 = async (c: HTMLCanvasElement) => {
  const bytes = new Uint8Array(await (await asPng(c)).arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
};
const pathOf = (url: string) => new URL(url, location.origin).pathname;

/** found things are where they were looked for: on the sheet, now */
export async function findIn(s: Subject, hint: string): Promise<Found[]> {
  const board = activeBoard()!;
  const { frame, picture } = await sent(s);
  const r = await post(board.boardId, { do: "find", image: await base64(picture), ...(hint ? { ask: hint } : {}), request_id: crypto.randomUUID() });
  return onSheet(s, frame, r.things);
}
const post = (board: string, json: object) => api<PictureAnswer>(`/api/boards/${encodeURIComponent(board)}/pictures/ai`, { method: "POST", json });

export async function ask(card: string, art: VectorArt, a: Asked): Promise<void> {
  const board = activeBoard();
  if (!board) return;
  const id = crypto.randomUUID();
  jobs = [...jobs.filter((j) => j.state === "going" || j.card === card).slice(-11), { id, card, what: a.what, says: a.says, from: Date.now(), state: "going", made: [], hid: [], ask: a }];
  told.forEach((f) => f());
  try {
    const { subject: s } = a;
    const shot = s ? await sent(s) : null;
    const mask = s && shot && a.area ? maskOf(s, shot.frame, a.area) : null;
    if (a.area && !mask) throw new Error("The area isn't on what is picked. Draw it there, or clear it");
    const box: VectorBox = s?.box ?? { x: 0, y: 0, w: art.w, h: art.h };
    const r = await post(board.boardId, {
      do: a.what,
      size: a.size,
      ask: a.words ?? a.says,
      ...(a.things ? { things: a.things } : {}),
      ...(shot ? { image: await base64(shot.picture) } : {}),
      ...(mask ? { mask: await base64(mask) } : {}),
      ...(a.what === "layers" || a.what === "make" ? { ratio: pictureFrame(box.w, box.h).ratio } : {}),
      request_id: id,
    });
    // where each goes, before the drawing is looked at: making the files takes a while
    const keep = async (c: Cut, name: string) => ({ src: pathOf((await uploadFile(new File([await asPng(c.canvas)], `${name}.png`, { type: "image/png" }), board.boardId)).url), box: c.box, name });
    const parts: Array<{ src: string; box: VectorBox; name: string }> = [];
    const plain = shot && shot.frame.at.w === shot.frame.w && shot.frame.at.h === shot.frame.h;
    for (const [i, f] of r.files.entries()) {
      const src = pathOf(f.url);
      const name = nameFor(a, i);
      const trim = a.what === "cut" || (a.what === "layers" && i > 0);
      if (!s || !shot || (plain && !trim && !mask)) parts.push({ src, box, name });
      else {
        const c = cutBack(s, shot.frame, await bitmapOf(src), { area: mask ? a.area : undefined, trim });
        if (c) parts.push(await keep(c, name));
      }
    }
    if (!parts.length) throw new Error(a.what === "cut" ? "It came back empty: what was named wasn't found in the picture" : "It came back empty");
    if (activeBoard() !== board) throw new Error("You left the grid before it was done. Its picture is in that grid's files");
    const now = board.vectorNodes(card);
    const ids = s?.ids ?? [];
    let made: string[];
    let hid: string[] = [];
    let put: VectorNode[];
    if (a.what === "layers") {
      const g = groupFor(now, ids, box, parts, `${s!.name}, in layers`, shapeId);
      [put, made, hid] = [g.put, [g.id], g.hid];
    } else {
      put = [];
      for (const p of parts) put.push(layerFor([...now, ...put], put.length ? [put[put.length - 1]!.id] : ids, p.box, p.src, p.name, shapeId(), "cover"));
      made = put.map((n) => n.id);
    }
    if (!board.putVectors(card, put)) throw new Error("This grid can't be written now. The picture is in its files");
    set(id, { state: "done", made, hid });
    if (!document.querySelector("[data-vector-editor]")) toast(`${a.says}: done, as a layer in the drawing`, "ok");
  } catch (e) {
    set(id, { state: "failed", error: (e as Error).message });
  }
}
function nameFor(a: Asked, i: number): string {
  const short = a.says.length > 48 ? `${a.says.slice(0, 46).trimEnd()}…` : a.says;
  if (a.what === "cut") return a.things?.[i] ?? short;
  if (a.what === "layers") return i ? `Layer ${i}` : "Background";
  return short;
}

/** the area lifted off what is seen there, as a layer: nothing is sent and nothing is paid */
export async function lift(card: string, s: Subject, area: Area): Promise<string | null> {
  const board = activeBoard();
  const b = areaBox(area);
  if (!board || !b) return null;
  const own = await artCanvas(s.nodes, { w: s.box.w, h: s.box.h }, Math.min(4096, Math.max(1024, Math.max(s.box.w, s.box.h) * 2)));
  const c = cutBack(s, { ratio: "1:1", w: own.width, h: own.height, at: { x: 0, y: 0, w: own.width, h: own.height } }, own, { area });
  if (!c) return null;
  const up = await uploadFile(new File([await asPng(c.canvas)], "Lifted.png", { type: "image/png" }), board.boardId);
  const n = layerFor(board.vectorNodes(card), s.ids, c.box, pathOf(up.url), `${s.name}, a part`, shapeId());
  return board.putVectors(card, [n]) ? n.id : null;
}

/** the subject small, for the panel to show what an ask is about */
export const thumb = (s: Subject, most: number) => artCanvas(s.nodes, { w: s.box.w, h: s.box.h }, most);

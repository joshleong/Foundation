/** What of a drawing is sent to be changed, and what came back made to lie where it came from (place.ts puts it in). */
import { pictureFrame, vectorPlaces, type PictureFrame, type VectorArt, type VectorBox, type VectorNode } from "@foundation/protocol";
import { topmost, unionOf } from "../edit";
import { nameOf } from "../icons";
import { handedOf } from "../made";
import { canvas, pixels } from "../paint/brush";
import type { Pt } from "../path";
import { artCanvas } from "../svgOut";
import { layArea, type Area } from "./area";
import type { Subject } from "./place";

/** what is picked, or with nothing picked all that is seen */
export function subjectOf(nodes: readonly VectorNode[], picked: readonly string[], art: VectorArt): Subject | null {
  const some = topmost(nodes, picked).filter((n) => !n.hidden);
  if (!some.length) return nodes.some((n) => !n.hidden && !n.ink) ? { ids: [], name: "The whole sheet", box: { x: 0, y: 0, w: art.w, h: art.h }, nodes: [...nodes] } : null;
  const places = vectorPlaces(nodes);
  const box = unionOf(some.flatMap((n) => places.get(n.id)?.box ?? []));
  const h = handedOf(nodes, some.map((n) => n.id));
  return box && h && box.w > 0 && box.h > 0 ? { ids: some.map((n) => n.id), name: some.length === 1 ? nameOf(some[0]!) : `${some.length} shapes`, box, nodes: h.nodes } : null;
}

export interface Sent {
  frame: PictureFrame;
  picture: HTMLCanvasElement;
}
/** the subject as the picture that is sent: in the nearest shape the model takes, with a margin where its own differs */
export async function sent(s: Subject): Promise<Sent> {
  const frame = pictureFrame(s.box.w, s.box.h);
  const own = await artCanvas(s.nodes, { w: s.box.w, h: s.box.h }, Math.max(frame.at.w, frame.at.h));
  const [picture, g] = canvas(frame.w, frame.h);
  // white round a picture that fills its box; round one that lets things through, nothing
  if (!seesThrough(own)) {
    g.fillStyle = "white";
    g.fillRect(0, 0, frame.w, frame.h);
  }
  g.drawImage(own, frame.at.x, frame.at.y, frame.at.w, frame.at.h);
  return { frame, picture };
}
function seesThrough(c: HTMLCanvasElement): boolean {
  const [, g] = canvas(32, 32);
  g.drawImage(c, 0, 0, 32, 32);
  const { data } = g.getImageData(1, 1, 30, 30);
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 250) return true;
  return false;
}
const into = (s: Subject, at: VectorBox) => ([x, y]: Pt): Pt => [at.x + ((x - s.box.x) / s.box.w) * at.w, at.y + ((y - s.box.y) / s.box.h) * at.h];

/** the area as a mask the size of what is sent: white where it may change. Null when none of it is in the subject */
export function maskOf(s: Subject, frame: PictureFrame, area: Area): HTMLCanvasElement | null {
  const [c, g] = canvas(frame.w, frame.h);
  layArea(g, area, into(s, frame.at), ["white", "black"]);
  // the margin is not the person's picture: it stays as it is
  const [whole, w] = canvas(frame.w, frame.h);
  w.fillStyle = "black";
  w.fillRect(0, 0, frame.w, frame.h);
  const { x, y, w: aw, h: ah } = frame.at;
  w.drawImage(c, x, y, aw, ah, x, y, aw, ah);
  const { data } = w.getImageData(x, y, aw, ah);
  for (let i = 0; i < data.length; i += 4) if (data[i]! > 127) return whole;
  return null;
}

export interface Cut {
  canvas: HTMLCanvasElement;
  /** where it is on the sheet */
  box: VectorBox;
}
/**
 * What came back, as it goes in: its margin off, and, where only an area was to change, nothing outside that area, with
 * an edge that fades into what is under it. So whatever the model did elsewhere, the rest of the picture is the person's.
 */
export function cutBack(s: Subject, frame: PictureFrame, back: CanvasImageSource & { width: number; height: number }, { area, trim }: { area?: Area; trim?: boolean } = {}): Cut | null {
  const [kx, ky] = [back.width / frame.w, back.height / frame.h];
  const at = { x: frame.at.x * kx, y: frame.at.y * ky, w: frame.at.w * kx, h: frame.at.h * ky };
  const [c, g] = canvas(Math.max(1, Math.round(at.w)), Math.max(1, Math.round(at.h)));
  g.imageSmoothingQuality = "high";
  g.drawImage(back, at.x, at.y, at.w, at.h, 0, 0, c.width, c.height);
  let seen: VectorBox | null = { x: 0, y: 0, w: c.width, h: c.height };
  if (area) {
    const soft = Math.max(2, Math.round(Math.max(c.width, c.height) * 0.006));
    const [hard, h] = canvas(c.width, c.height);
    layArea(h, area, into(s, seen), ["white", "black"]);
    // drawn small and laid large, an edge is soft in every browser; the outer half of the softness is taken off, so it fades inside the line
    const [small, m] = canvas(Math.max(1, Math.ceil(c.width / soft)), Math.max(1, Math.ceil(c.height / soft)));
    m.imageSmoothingQuality = "high";
    m.drawImage(hard, 0, 0, small.width, small.height);
    asAlpha(m, (v) => (v - 128) * 2);
    asAlpha(h, (v) => v);
    g.globalCompositeOperation = "destination-in";
    g.drawImage(small, 0, 0, c.width, c.height);
    // and nothing at all is left past it
    g.drawImage(hard, 0, 0);
    g.globalCompositeOperation = "source-over";
  }
  if (area || trim) seen = inkBox(g);
  if (!seen) return null;
  const px = pixels(seen, c)!;
  const [out, o] = canvas(px.w, px.h);
  o.drawImage(c, px.x, px.y, px.w, px.h, 0, 0, px.w, px.h);
  const [ux, uy] = [s.box.w / c.width, s.box.h / c.height];
  return { canvas: out, box: { x: s.box.x + px.x * ux, y: s.box.y + px.y * uy, w: px.w * ux, h: px.h * uy } };
}
/** a grey picture as how much shows */
function asAlpha(g: CanvasRenderingContext2D, to: (v: number) => number) {
  const d = g.getImageData(0, 0, g.canvas.width, g.canvas.height);
  for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = to(d.data[i]!);
  g.putImageData(d, 0, 0);
}
/** the box of what is there at all */
function inkBox(g: CanvasRenderingContext2D): VectorBox | null {
  const { width: w, height: h } = g.canvas;
  const { data } = g.getImageData(0, 0, w, h);
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3]! > 6) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

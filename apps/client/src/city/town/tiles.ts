/**
 * A town's picture as a map keeps one (2026-12-30, Josh: "treat it like a google maps esque progressive load … as you
 * zoom in you get more details and we preserve performance and a long view"). The whole of it is one tile, and each level
 * nearer cuts every tile in four, each as many pixels as the one it came from. The whole one is drawn first and kept, so
 * a town is never blank; the nearer ones are drawn only for the part that is looked at, once the hand rests.
 *
 * Pure: which tiles a view wants, and what to draw where some are still to come.
 */
import type { Eye } from "./studio";
import { gridEye, SLANT, type Frame } from "./view";

/** how a picture is cut */
export interface Cut {
  frame: Frame;
  /** a tile's pixels: the shape of the picture, and about as many whatever shape that is */
  tile: { w: number; h: number };
  /** pixels a metre at the whole tile */
  base: number;
  /** how many times it is cut: some 40 pixels a metre at the nearest */
  deepest: number;
}
export function cutOf(frame: Frame, pixels = 900_000): Cut {
  const w = Math.round(Math.min(2400, (2400 * frame.w) / frame.h, Math.sqrt((pixels * frame.w) / frame.h)));
  const base = w / frame.w;
  return { frame, tile: { w, h: Math.round((w * frame.h) / frame.w) }, base, deepest: Math.max(0, Math.round(Math.log2(40 / base))) };
}

export interface Cell {
  z: number;
  x: number;
  y: number;
}
/** a part of the picture, 0 to 1 across it and down it */
export interface Part {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export const cellKey = (c: Cell) => `${c.z}/${c.x}/${c.y}`;
export const partOf = ({ z, x, y }: Cell): Part => {
  const n = 2 ** z;
  return { x0: x / n, y0: y / n, x1: (x + 1) / n, y1: (y + 1) / n };
};
export const eyeOf = (c: Cell, { frame: f, base }: Cut): Eye => {
  const p = partOf(c);
  return { ...gridEye(base * 2 ** c.z, f), x: f.mid[0] + ((p.x0 + p.x1) / 2 - 0.5) * f.w, y: f.mid[1] + (((p.y0 + p.y1) / 2 - 0.5) * f.h) / SLANT };
};
/** the level that has enough for so many pixels a metre: a little under is not seen */
export const levelFor = (k: number, base: number, deepest: number): number => {
  let z = 0;
  while (z < deepest && base * 2 ** z < k * 0.8) z++;
  return z;
};
/** the cells of a level that a part touches, nearest to its middle first */
export function cellsIn(p: Part, z: number): Cell[] {
  const n = 2 ** z;
  const out: Cell[] = [];
  const e = 1e-6;
  for (let y = Math.max(0, Math.floor(p.y0 * n + e)); y < Math.min(n, Math.ceil(p.y1 * n - e)); y++)
    for (let x = Math.max(0, Math.floor(p.x0 * n + e)); x < Math.min(n, Math.ceil(p.x1 * n - e)); x++) out.push({ z, x, y });
  const [mx, my] = [((p.x0 + p.x1) / 2) * n - 0.5, ((p.y0 + p.y1) / 2) * n - 0.5];
  return out.sort((a, b) => Math.hypot(a.x - mx, a.y - my) - Math.hypot(b.x - mx, b.y - my));
}
export const covers = (a: Part, b: Part, by = 0) => a.x0 <= b.x0 + by && a.y0 <= b.y0 + by && a.x1 >= b.x1 - by && a.y1 >= b.y1 - by;

export interface Piece<T> {
  /** what is drawn, and the part of the town it holds */
  tile: T;
  of: Cell;
  /** where it goes */
  at: Part;
}
/**
 * What to draw for one cell with the tiles there are: itself, or the four it is cut into, or the part of a wider one
 * that lies over it. Empty only while not even the whole tile is there.
 */
export function piecesFor<T>(c: Cell, has: (c: Cell) => T | undefined, deepest: number): Piece<T>[] {
  const own = has(c);
  if (own) return [{ tile: own, of: c, at: partOf(c) }];
  if (c.z < deepest) {
    const four = [0, 1, 2, 3].map((i): Cell => ({ z: c.z + 1, x: c.x * 2 + (i % 2), y: c.y * 2 + (i >> 1) }));
    const tiles = four.map(has);
    if (tiles.every((t) => t !== undefined)) return four.map((of, i) => ({ tile: tiles[i] as T, of, at: partOf(of) }));
  }
  return wider(c, has);
}
/** the nearest tile over a cell, cut to it */
export function wider<T>(c: Cell, has: (c: Cell) => T | undefined): Piece<T>[] {
  for (let of = c; of.z > 0; ) {
    of = { z: of.z - 1, x: of.x >> 1, y: of.y >> 1 };
    const tile = has(of);
    if (tile) return [{ tile, of, at: partOf(c) }];
  }
  return [];
}

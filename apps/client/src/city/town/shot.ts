/**
 * The tiles of every town on the grid (tiles.ts), drawn by one renderer that is let go a while after the last. What is
 * asked for is asked afresh before each few tiles, so what one looks at now comes first and what one has left is not
 * drawn; and nothing is drawn while the view moves. A tile is added up pass by pass, one thing asked of the card at a time.
 */
import { onCamera } from "../../state/camera";
import { eyeOf, TILE, cellKey, type Cell } from "./tiles";
import { gridEye, SEEN } from "./view";
import type { TownModel } from "./build";
import type { Figures, Studio, TownLook } from "./studio";

export type Light = "day" | "night";
export interface Tile {
  picture: HTMLCanvasElement;
  /** what stood when it was drawn */
  sig: string;
  born: number;
  used: number;
}
export interface Near {
  w: number;
  h: number;
  d: Float32Array;
}
/** a tile someone wants; the lowest rank is drawn first, then the widest on the screen */
export interface Want {
  cell: Cell;
  light: Light;
  rank: number;
}
export interface Asker {
  id: string;
  model: TownModel;
  sig: string;
  look: (l: Light) => TownLook;
  /** what is missing, the most wanted first */
  wants: () => Want[];
  /** how much of the screen it is on */
  seen: () => number;
  onTile: () => void;
  onFail: (why: string) => void;
}

/** enough light for a still, and what a machine drawing without a graphics card is held to */
const PASSES = 14;
const SLOW_PASSES = 5;
/** tiles under one light: they share its shadows, which cost the most */
const TOGETHER = 4;
/** tiles kept, 3.6 MB each */
const KEEP = 72;
const NEAR_W = 1440;
const PEOPLE_K = 24;
/** how long the view rests before anything is drawn */
const REST_MS = 90;
const LET_GO_MS = 45_000;

let studio: Studio | null = null;
let letGo = 0;
let slow = false;
/** a machine that draws without a card: it gets less light, fewer levels and no fades */
export const drawsSlowly = () => slow;
const askers = new Set<Asker>();
let busy = false;
let held = 0;
let movedAt = -1e9;
let watching = false;
/** no pictures for the grid while a town is open full screen over it; returns the way to go on */
export function holdShots(): () => void {
  held++;
  let done = false;
  return () => {
    if (!done) held--;
    done = true;
    void pump();
  };
}

const tiles = new Map<string, Tile>();
const key = (id: string, light: Light, c: Cell) => `${id}|${light}|${cellKey(c)}`;
export function tileOf(id: string, light: Light, c: Cell): Tile | undefined {
  const t = tiles.get(key(id, light, c));
  if (t) t.used = performance.now();
  return t;
}
function keep(k: string, t: Tile) {
  tiles.set(k, t);
  if (tiles.size <= KEEP) return;
  // the whole of each town stays; of the rest, what was looked at longest ago goes
  const old = [...tiles].filter(([n]) => !n.endsWith("|0/0/0")).sort((a, b) => a[1].used - b[1].used);
  for (const [n, o] of old.slice(0, tiles.size - KEEP)) {
    tiles.delete(n);
    o.picture.width = 0;
  }
}
const nears = new WeakMap<TownModel, Near>();
const figures = new Map<Light, Figures>();
/** how near the town is at each point, to know who is behind a wall; there once its first picture is */
export const nearOf = (m: TownModel) => nears.get(m);
export const figuresOf = (l: Light) => figures.get(l);

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** the card has drawn what it was asked for, and the view is still */
async function rest(s?: Studio) {
  await s?.drawn();
  await sleep(4);
  for (;;) {
    const since = performance.now() - movedAt;
    if (held) await sleep(250);
    else if (since < REST_MS) await sleep(REST_MS - since + 4);
    else return;
  }
}

function next(): { who: Asker; light: Light; cells: Cell[] } | null {
  let best: { who: Asker; list: Want[]; seen: number } | null = null;
  for (const who of askers) {
    const list = who.wants();
    if (!list.length) continue;
    const seen = who.seen();
    if (!best || list[0].rank < best.list[0].rank || (list[0].rank === best.list[0].rank && seen > best.seen)) best = { who, list, seen };
  }
  // no renderer is made for what is out of sight
  if (!best || (!studio && !best.seen)) return null;
  const [a] = best.list;
  return { who: best.who, light: a.light, cells: best.list.filter((w) => w.light === a.light && w.cell.z === a.cell.z && w.rank === a.rank).slice(0, slow ? 1 : TOGETHER).map((w) => w.cell) };
}

async function take({ who, light, cells }: NonNullable<ReturnType<typeof next>>) {
  if (!studio) {
    const { Studio } = await import("./studio");
    studio = new Studio(document.createElement("canvas"));
    studio.look(who.look(light), light === "night");
    studio.stand(who.model);
    await studio.warm();
  }
  const s = studio;
  s.stand(who.model);
  s.look(who.look(light), light === "night");
  await rest(s);
  const eyes = cells.map(eyeOf);
  const whole = cells[0].z === 0;
  const put = (i: number) => {
    s.show(i);
    const picture = document.createElement("canvas");
    picture.width = TILE.w;
    picture.height = TILE.h;
    const c = picture.getContext("2d")!;
    c.drawImage(s.renderer.domElement, 0, 0);
    soften(c, cells[i]);
    const k = key(who.id, light, cells[i]);
    keep(k, { picture, sig: who.sig, born: performance.now(), used: performance.now() });
  };
  let passes = slow ? SLOW_PASSES : PASSES;
  for (let n = 0; n < passes; n++) {
    const began = performance.now();
    s.many(eyes, TILE.w, TILE.h, n);
    await s.drawn();
    if (n === 0 && performance.now() - began > 400) {
      slow = true;
      passes = SLOW_PASSES;
      // something to look at while the rest of the light comes
      if (whole && !tiles.has(key(who.id, light, cells[0]))) {
        put(0);
        who.onTile();
      }
    }
    await rest();
    // looked away from, or built on: not this one any more
    if (!askers.has(who)) return;
    if (!whole && !who.wants().some((w) => cells.some((c) => cellKey(c) === cellKey(w.cell) && w.light === light))) return;
  }
  cells.forEach((_, i) => put(i));
  who.onTile();
  if (!nears.has(who.model)) {
    await rest(s);
    s.view(gridEye(TILE.w / SEEN.w), TILE.w, TILE.h);
    const h = Math.round((NEAR_W * TILE.h) / TILE.w);
    nears.set(who.model, { w: NEAR_W, h, d: s.near(NEAR_W, h) });
  }
  if (!figures.has(light)) {
    await rest(s);
    figures.set(light, s.figures(gridEye(1), PEOPLE_K));
  }
}
/** the picture ends softly: nothing in it is cut by its edge */
function soften(c: CanvasRenderingContext2D, { z, x, y }: Cell) {
  const n = 2 ** z;
  c.globalCompositeOperation = "destination-in";
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, "transparent");
    g.addColorStop(1, "black");
    c.fillStyle = g;
    c.fillRect(0, 0, TILE.w, TILE.h);
  };
  const [w, h] = [TILE.w * 0.02 * n, TILE.h * 0.02 * n];
  if (x === 0) edge(0, 0, w, 0);
  if (x === n - 1) edge(TILE.w, 0, TILE.w - w, 0);
  if (y === 0) edge(0, 0, 0, h);
  if (y === n - 1) edge(0, TILE.h, 0, TILE.h - h);
}
function drop() {
  studio?.dispose();
  studio = null;
}
async function pump() {
  if (busy) return;
  busy = true;
  window.clearTimeout(letGo);
  // every town that is asking has asked by then
  await sleep(40);
  for (;;) {
    await rest();
    const n = next();
    if (!n) break;
    try {
      await take(n);
    } catch (e) {
      n.who.onFail((e as Error).message);
      askers.delete(n.who);
      drop();
    }
  }
  busy = false;
  window.clearTimeout(letGo);
  letGo = window.setTimeout(() => busy || drop(), LET_GO_MS);
}
/** a town that wants tiles, until the returned is called; `pokeShots` when what it wants has changed */
export function askFor(a: Asker): () => void {
  if (!watching) {
    watching = true;
    onCamera(() => (movedAt = performance.now()));
  }
  askers.add(a);
  void pump();
  return () => void askers.delete(a);
}
export const pokeShots = () => void pump();
export const restingFor = () => performance.now() - movedAt;

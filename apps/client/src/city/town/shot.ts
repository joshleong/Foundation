/**
 * The tiles of every town on the grid (tiles.ts), drawn by one renderer that is let go a while after the last. What is
 * asked for is asked afresh before each few tiles, so what one looks at now comes first and what one has left is not
 * drawn; and nothing is drawn while the view moves. A tile is added up pass by pass, one thing asked of the card at a time.
 */
import { onCamera } from "../../state/camera";
import { eyeOf, cellKey, type Cell, type Cut } from "./tiles";
import { gridEye, SLANT } from "./view";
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
  cut: Cut;
  /** a town: people walk in it, so who is behind what is asked of it, and its edge is soft. A way between two is neither */
  walked?: boolean;
  /** trains bend on it */
  bends?: boolean;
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
/** the pixels kept in tiles, 4 bytes each */
const KEEP = 80_000_000;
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
  let much = 0;
  for (const o of tiles.values()) much += o.picture.width * o.picture.height;
  if (much <= KEEP) return;
  // the whole of each town stays; of the rest, what was looked at longest ago goes
  const old = [...tiles].filter(([n]) => !n.endsWith("|0/0/0")).sort((a, b) => a[1].used - b[1].used);
  for (const [n, o] of old) {
    if (much <= KEEP) break;
    much -= o.picture.width * o.picture.height;
    tiles.delete(n);
    o.picture.width = 0;
  }
}
/** a picture no one will ask for again */
export function forget(id: string) {
  for (const [n, t] of tiles) if (n.startsWith(`${id}|`)) {
    tiles.delete(n);
    t.picture.width = 0;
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
  s.within(who.walked ? who.cut.frame : null);
  s.look(who.look(light), light === "night");
  await rest(s);
  const { cut } = who;
  const { tile, frame } = cut;
  const eyes = cells.map((c) => eyeOf(c, cut));
  const whole = cells[0].z === 0;
  const put = (i: number) => {
    s.show(i);
    const picture = document.createElement("canvas");
    picture.width = tile.w;
    picture.height = tile.h;
    const c = picture.getContext("2d")!;
    c.drawImage(s.renderer.domElement, 0, 0);
    if (who.walked) soften(c, cut, cells[i], who.model.out);
    const k = key(who.id, light, cells[i]);
    keep(k, { picture, sig: who.sig, born: performance.now(), used: performance.now() });
  };
  let passes = slow ? SLOW_PASSES : PASSES;
  for (let n = 0; n < passes; n++) {
    const began = performance.now();
    s.many(eyes, tile.w, tile.h, n);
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
  if (who.walked && !nears.has(who.model)) {
    await rest(s);
    s.view(gridEye(cut.base, frame), tile.w, tile.h);
    const h = Math.round((NEAR_W * frame.h) / frame.w);
    nears.set(who.model, { w: NEAR_W, h, d: s.near(NEAR_W, h) });
  }
  if (!figures.has(light)) {
    await rest(s);
    figures.set(light, s.figures(gridEye(1, frame), PEOPLE_K));
  }
  const all = figures.get(light)!;
  if (who.bends && !all.bends) {
    await rest(s);
    all.bends = s.bends(gridEye(1, frame), 14);
  }
}
/** the picture ends softly: nothing in it is cut by its edge, but for what goes on past it, which another picture takes up there (ways.tsx) */
function soften(c: CanvasRenderingContext2D, { tile: TILE, base, frame: { mid } }: Cut, { z, x, y }: Cell, out: TownModel["out"]) {
  const n = 2 ** z;
  if (x && y && x < n - 1 && y < n - 1) return;
  const mask = document.createElement("canvas");
  mask.width = TILE.w;
  mask.height = TILE.h;
  const m = mask.getContext("2d")!;
  m.fillRect(0, 0, TILE.w, TILE.h);
  m.globalCompositeOperation = "destination-in";
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const g = m.createLinearGradient(x0, y0, x1, y1);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) g.addColorStop(t, `color-mix(in srgb, black ${t * t * (3 - 2 * t) * 100}%, transparent)`);
    m.fillStyle = g;
    m.fillRect(0, 0, TILE.w, TILE.h);
  };
  const w = 6.5 * base * n;
  const h = w * 0.625;
  if (x === 0) edge(0, 0, w, 0);
  if (x === n - 1) edge(TILE.w, 0, TILE.w - w, 0);
  if (y === 0) edge(0, 0, 0, h);
  if (y === n - 1) edge(0, TILE.h, 0, TILE.h - h);
  m.globalCompositeOperation = "source-over";
  // the ground's own metres: across as they are, and away from one shorter
  const k = base * n;
  m.setTransform(k, 0, 0, k * SLANT, TILE.w * n * 0.5 - x * TILE.w - mid[0] * k, TILE.h * n * 0.5 - y * TILE.h - mid[1] * k * SLANT);
  for (const { line, half } of out) {
    m.beginPath();
    line.forEach((p, i) => (i ? m.lineTo(p[0], p[1]) : m.moveTo(p[0], p[1])));
    m.lineWidth = 2 * half;
    m.stroke();
  }
  c.globalCompositeOperation = "destination-in";
  c.drawImage(mask, 0, 0);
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

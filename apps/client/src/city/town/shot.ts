/**
 * Pictures of towns for the grid, taken one at a time by one renderer that is let go a few seconds after the last
 * (characters/portrait.ts does the same for people). A picture is added up pass by pass, each in a gap of the page's.
 */
import { SEEN } from "./view";
import type { TownModel } from "./build";
import type { Eye, Sight, Sprites, Studio, TownLook } from "./studio";

export interface Shot {
  picture: HTMLCanvasElement;
  /** how near the town is at each point of the picture, to know who is behind a wall */
  near: Near;
  sight: Sight;
  people: Sprites;
}
export interface Near {
  w: number;
  h: number;
  d: Float32Array;
}
interface Job {
  id: string;
  model: TownModel;
  look: TownLook;
  night: boolean;
  w: number;
  h: number;
  eye: Eye;
  live: boolean;
  /** how much of the screen it is on: the largest is drawn first */
  seen: () => number;
  /** each picture as it gets better; the last one is `done` */
  onPicture: (s: Shot, done: boolean) => void;
  onFail: (why: string) => void;
}
/** enough light for a still, and what a machine drawing without a graphics card is held to */
const PASSES = 14;
const SLOW_PASSES = 5;
const NEAR_W = 720;

let studio: Studio | null = null;
let stands: TownModel | null = null;
let letGo = 0;
const waiting: Job[] = [];
let busy = false;
let held = 0;
/** no pictures for the grid while a town is open full screen over it; returns the way to go on */
export function holdShots(): () => void {
  held++;
  let done = false;
  return () => {
    if (!done) held--;
    done = true;
  };
}
const gap = async (s: Studio) => {
  await s.drawn();
  do await new Promise<void>((r) => setTimeout(r, held ? 250 : 6));
  while (held);
};

async function take(job: Job) {
  if (!job.live) return;
  window.clearTimeout(letGo);
  try {
    if (!studio) {
      const { Studio } = await import("./studio");
      studio = new Studio(document.createElement("canvas"));
      stands = null;
    }
    const s = studio;
    s.look(job.look, job.night);
    if (stands !== job.model) s.stand((stands = job.model));
    await gap(s);
    const people = s.sprites(job.eye);
    await gap(s);
    s.view(job.eye, job.w, job.h);
    const nh = Math.round((NEAR_W * job.h) / job.w);
    const near: Near = { w: NEAR_W, h: nh, d: s.near(NEAR_W, nh) };
    const sight = s.sight();
    let passes = PASSES;
    const began = performance.now();
    for (let n = 1; n <= passes; n++) {
      if (!job.live) return;
      s.pass();
      await gap(s);
      if (n === 1 && performance.now() - began > 500) passes = SLOW_PASSES;
      if (n === 1 || n === passes) {
        s.show();
        const c = document.createElement("canvas");
        c.width = job.w;
        c.height = job.h;
        c.getContext("2d")!.drawImage(s.renderer.domElement, 0, 0);
        job.onPicture({ picture: c, near, sight, people }, n === passes);
      }
    }
  } catch (e) {
    if (job.live) job.onFail((e as Error).message);
    drop();
  } finally {
    window.clearTimeout(letGo);
    letGo = window.setTimeout(drop, 6000);
  }
}
function drop() {
  studio?.dispose();
  studio = null;
  stands = null;
}
async function pump() {
  if (busy) return;
  busy = true;
  // every town that is asking has asked by then
  await new Promise((r) => setTimeout(r, 60));
  while (waiting.length) {
    if (held) {
      await new Promise((r) => setTimeout(r, 250));
      continue;
    }
    let best = 0;
    for (let i = 1; i < waiting.length; i++) if (waiting[i].seen() > waiting[best].seen()) best = i;
    await take(waiting.splice(best, 1)[0]);
  }
  busy = false;
}
/** ask for a picture; returns the way to not want it any more */
export function shoot(o: Omit<Job, "live" | "h">): () => void {
  const job: Job = { ...o, h: Math.round((o.w * SEEN.h) / SEEN.w), live: true };
  waiting.push(job);
  void pump();
  return () => void (job.live = false);
}

/**
 * What moves in a city: drawn over its still picture (draw.ts), so a frame costs a few hundred dots and nothing of the
 * city itself is painted again. Everything has its reason: cars on the streets there are, boats on open water, smoke
 * over what burns something, a train only where a railway joins this city to another, a plane only on an air route, a
 * crane over a building raised in the last day, and each citizen on the street outside its home.
 *
 * One clock for the whole grid, at most 24 frames a second, asked only of plates that are on screen (CityPlate).
 */

import { buildingHeight, CITY_H, CITY_W, onLand, type City, type CityWay, type Pt } from "@foundation/protocol";
import { lens, pool, tint, type Looks, type View } from "./draw";
import { along, dice, hash, lineLength, type CityPlan, type Road } from "./plan";

export interface Life {
  draw(c: CanvasRenderingContext2D, v: View, t: number, night: number, looks: Looks): void;
  /** where each citizen is now, for a name beside it */
  at(citizen: string, t: number): Pt | null;
}

interface Car {
  road: Road;
  off: number;
  speed: number;
  way: 1 | -1;
  lane: number;
  dark: boolean;
}
const CARS: Record<Road["kind"], [every: number, speed: number]> = { street: [190, 8], avenue: [44, 12], highway: [30, 24], rail: [0, 0], path: [0, 0], road: [0, 0], track: [0, 0] };
const DAY = 86_400_000;
const wrap = (t: number, n: number) => ((t % n) + n) % n;

/** the point on the city's roads nearest to `p`, as a road and how far along it */
function outside(roads: readonly Road[], p: Pt): { road: Road; at: number } | null {
  let best: { road: Road; at: number } | null = null;
  let bestD = 160;
  for (const road of roads) {
    if (road.kind === "rail" || road.kind === "highway") continue;
    for (let t = 0; t <= road.length; t += 8) {
      const q = along(road.line, t);
      const d = Math.hypot(q.x - p[0], q.y - p[1]);
      if (d < bestD) {
        bestD = d;
        best = { road, at: t };
      }
    }
  }
  return best;
}

export function makeLife(city: City, plan: CityPlan, ways: ReadonlySet<CityWay>, now = Date.now()): Life {
  const roll = dice(hash(`${plan.id}:life`));
  const cars: Car[] = [];
  for (const road of plan.roads) {
    const [every, speed] = CARS[road.kind];
    if (!every) continue;
    const n = Math.min(60, Math.floor(road.length / every + roll()));
    for (let i = 0; i < n; i++) cars.push({ road, off: roll() * road.length, speed: speed * (0.7 + 0.6 * roll()), way: roll() > 0.5 ? 1 : -1, lane: road.kind === "highway" ? 3.6 + 3.9 * Math.floor(roll() * 2.99) : road.width * 0.17, dark: roll() > 0.6 });
  }
  // boats: a slow run along a chord of open water, turned at each end
  const boats: Array<{ line: Pt[]; length: number; off: number; speed: number; big: boolean }> = [];
  for (const l of plan.lands) {
    if (l.kind !== "water") continue;
    if (l.width) {
      if (l.width >= 24) boats.push({ line: l.shape, length: lineLength(l.shape), off: roll() * 900, speed: 5, big: l.width > 40 });
      continue;
    }
    for (let i = 0, tries = 0; i < 9 && tries < 160; tries++) {
      const p: Pt = [roll() * CITY_W, roll() * CITY_H];
      const a = roll() * Math.PI * 2;
      const r = 90 + roll() * 260;
      const q: Pt = [p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r];
      if (![0, 0.25, 0.5, 0.75, 1].every((f) => {
        const m: Pt = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
        return onLand(l, m) && ([[22, 0], [-22, 0], [0, 22], [0, -22]] as Pt[]).every(([x, y]) => onLand(l, [m[0] + x, m[1] + y]));
      })) continue;
      boats.push({ line: [p, q], length: r, off: roll() * r, speed: 4 + roll() * 5, big: roll() > 0.6 });
      i++;
    }
  }
  const smoke = city.buildings.filter((b) => b.kind === "works" || b.kind === "workshop").map((b) => ({ at: b.pos, z: buildingHeight(b), seed: roll() }));
  const cranes = city.buildings.filter((b) => now - b.at < DAY).slice(-3).map((b) => ({ at: b.pos, z: buildingHeight(b), seed: roll() }));
  const trains = ways.has("rail") ? plan.roads.filter((r) => r.kind === "rail" && r.length > 60).map((road) => ({ road, off: roll() * 60 })) : [];
  const field = ways.has("air") ? city.buildings.find((b) => b.kind === "airfield") : undefined;
  const clouds = Array.from({ length: 4 }, (): Cloud => ({
    x: roll() * 2300,
    y: roll() * CITY_H,
    s: 0.7 + roll() * 0.8,
    // broad in the middle, thinner to its ends
    puffs: Array.from({ length: 48 }, (_, i) => {
      const x = (i / 47 - 0.5) * 2;
      const r = (50 + roll() * 34) * (1 - Math.abs(x) * 0.45);
      return [x * 170, (roll() - 0.5) * 110 * (1 - x * x * 0.7), r];
    }),
    art: new Map(),
  }));
  const twinkles = plan.masses.filter((_, i) => i % 11 === 0).slice(0, 160).map((m) => ({ m, p: roll() * 40, s: 7 + roll() * 16 }));

  const home = new Map<string, ReturnType<typeof outside>>();
  for (const c of city.citizens) {
    const last = city.buildings.filter((b) => b.by.citizen === c.id).at(-1);
    const b = city.buildings.find((x) => x.id === c.home) ?? last;
    home.set(c.id, b ? outside(plan.roads, b.pos) : null);
  }
  const order = new Map(city.citizens.map((c, i) => [c.id, i]));
  const at = (id: string, t: number): Pt | null => {
    const h = home.get(id);
    if (!h) return null;
    const i = order.get(id) ?? 0;
    // a walk up the street and back, each at its own pace; two who share a door keep apart
    const s = h.at + Math.sin(t / (9 + i * 1.7) + i * 2.1) * Math.min(46, h.road.length / 3) + i * 9;
    const q = along(h.road.line, Math.max(0, Math.min(h.road.length, s)));
    const side = h.road.width / 2 + 1;
    return [q.x - Math.sin(q.a) * side, q.y + Math.cos(q.a) * side];
  };

  let halo: { colour: string; el: HTMLCanvasElement } | null = null;

  return {
    at,
    draw(c, v, t, night, looks) {
      const l = lens(v);
      const { k } = v;
      const dark = night > 0.5;
      const look = dark ? looks.night : looks.day;
      const seen = (x: number, y: number, r = 20) => x > -r && y > -r && x < v.w + r && y < v.h + r;
      c.clearRect(0, 0, v.w, v.h);

      for (const b of boats) {
        const run = wrap(b.off + t * b.speed, b.length * 2);
        const q = along(b.line, run < b.length ? run : b.length * 2 - run);
        const a = run < b.length ? q.a : q.a + Math.PI;
        const x = l.x([q.x, q.y]);
        const y = l.y([q.x, q.y]);
        if (!seen(x, y, 40)) continue;
        const n = (b.big ? 9 : 5) * k;
        c.save();
        c.translate(x, y);
        c.rotate(a);
        c.strokeStyle = look["mark"];
        c.globalAlpha = dark ? 0.18 : 0.5;
        c.lineWidth = Math.max(0.4, 0.8 * k);
        c.beginPath();
        c.moveTo(-n * 4.4, -n * 0.9);
        c.lineTo(n * 0.3, 0);
        c.lineTo(-n * 4.4, n * 0.9);
        c.stroke();
        c.globalAlpha = 1;
        c.fillStyle = dark ? look["roof-3"] : look["mark-roof"];
        c.beginPath();
        c.ellipse(0, 0, Math.max(0.9, n), Math.max(0.5, n * 0.34), 0, 0, 6.284);
        c.fill();
        if (dark) {
          c.fillStyle = looks.lampWhite;
          c.fillRect(-0.7, -0.7, 1.4, 1.4);
        }
        c.restore();
      }

      // cars: by day a roof and its shade, by night two lights ahead and two behind
      const len = Math.max(dark ? 1.1 : 1.5, 4.4 * k);
      const wid = Math.max(dark ? 0.9 : 0.9, 1.9 * k);
      if (len > 1 && k > 0.24)
        for (const car of cars) {
          if (k < 0.5 && car.road.kind === "street") continue;
          const s = wrap(car.off + car.way * car.speed * t, car.road.length);
          const q = along(car.road.line, s);
          const p: Pt = [q.x - Math.sin(q.a) * car.lane * car.way, q.y + Math.cos(q.a) * car.lane * car.way];
          const x = l.x(p);
          const y = l.y(p);
          if (!seen(x, y)) continue;
          const cos = Math.cos(q.a) * car.way;
          const sin = Math.sin(q.a) * car.way;
          if (dark) {
            c.fillStyle = look.car;
            c.fillRect(x + (cos * len) / 2 - wid / 2, y + (sin * len) / 2 - wid / 2, wid, wid);
            c.fillStyle = look["car-2"];
            c.fillRect(x - (cos * len) / 2 - wid / 2, y - (sin * len) / 2 - wid / 2, wid * 0.9, wid * 0.9);
          } else {
            c.fillStyle = car.dark ? look["car-2"] : look.car;
            c.setTransform(cos, sin, -sin, cos, x, y);
            c.fillRect(-len / 2, -wid / 2, len, wid);
            c.setTransform(1, 0, 0, 1, 0, 0);
          }
        }

      for (const tr of trains) {
        // in from the edge, a wait at the platform, and out again
        const run = tr.road.length + 90;
        const cycle = run / 16;
        const u = wrap(t + tr.off, cycle * 2 + 14);
        const s = u < cycle ? u * 16 : u < cycle + 14 ? run : run - (u - cycle - 14) * 16;
        for (let i = 0; i < 6; i++) {
          const d = s - 90 + i * 15;
          if (d < 0 || d > tr.road.length) continue;
          const q = along(tr.road.line, d);
          const x = l.x([q.x, q.y]);
          const y = l.y([q.x, q.y]);
          c.save();
          c.translate(x, y);
          c.rotate(q.a);
          c.fillStyle = dark ? looks.window : look["mark-roof"];
          c.globalAlpha = dark ? 0.85 : 1;
          c.fillRect(-6.9 * k, -Math.max(0.8, 1.7 * k), 13.8 * k, Math.max(1.6, 3.4 * k));
          if (!dark) {
            c.fillStyle = look.glass;
            c.fillRect(-6.9 * k, -0.4 * k, 13.8 * k, 0.8 * k);
          }
          c.restore();
        }
      }

      if (dark) {
        // windows going out and coming on
        c.fillStyle = looks.window;
        for (const w of twinkles) {
          const on = Math.sin((t + w.p) / w.s) + Math.sin((t + w.p) / (w.s * 0.37));
          if (on < 0.4) continue;
          const top = w.m.z + w.m.h * 0.6;
          const x = l.x([w.m.x + w.m.w * 0.22, w.m.y + w.m.d * 0.3], top);
          const y = l.y([w.m.x + w.m.w * 0.22, w.m.y + w.m.d * 0.3], top);
          if (!seen(x, y)) continue;
          c.globalAlpha = Math.min(1, on - 0.4) * night;
          const s = Math.max(1, Math.min(2, 1.4 * k));
          c.fillRect(x, y, s, s);
        }
        c.globalAlpha = 1;
      }

      for (const s of smoke)
        for (let i = 0; i < 7; i++) {
          const f = wrap(t / 11 + i / 7 + s.seed, 1);
          const z = s.z + f * 70;
          const p: Pt = [s.at[0] + f * 62, s.at[1] - f * 30];
          c.globalAlpha = (1 - f) * (dark ? 0.1 : 0.34);
          c.fillStyle = dark ? looks.lampWhite : look["roof-0"];
          c.beginPath();
          c.arc(l.x(p, z), l.y(p, z), (2.4 + f * 13) * k, 0, 6.284);
          c.fill();
        }
      c.globalAlpha = 1;

      for (const s of cranes) {
        const z = s.z + 16;
        const a = t / (14 + s.seed * 10) + s.seed * 6;
        const foot: Pt = [s.at[0] + 9, s.at[1] - 9];
        const tip: Pt = [foot[0] + Math.cos(a) * 34, foot[1] + Math.sin(a) * 34];
        const tail: Pt = [foot[0] - Math.cos(a) * 11, foot[1] - Math.sin(a) * 11];
        const line = (a: [number, number], b: [number, number], colour: string, w: number, alpha: number) => {
          c.strokeStyle = colour;
          c.globalAlpha = alpha;
          c.lineWidth = Math.max(0.5, w * k);
          c.beginPath();
          c.moveTo(...a);
          c.lineTo(...b);
          c.stroke();
        };
        const up = (p: Pt): [number, number] => [l.x(p, z), l.y(p, z)];
        const down = (p: Pt): [number, number] => [l.x([p[0] + z * 0.5, p[1] + z * 0.37]), l.y([p[0] + z * 0.5, p[1] + z * 0.37])];
        const arm = dark ? looks.lampWhite : look["tile-1"];
        if (!dark) line(down(tail), down(tip), look.shadow, 1.6, 0.2);
        line([l.x(foot), l.y(foot)], up(foot), arm, 1.3, dark ? 0.3 : 0.7);
        line(up(tail), up(tip), arm, 1.7, dark ? 0.55 : 1);
        line(up(tail), up([foot[0] - Math.cos(a) * 6, foot[1] - Math.sin(a) * 6]), dark ? arm : look.ink, 4, dark ? 0.55 : 0.8);
        c.globalAlpha = 1;
        if (dark) {
          c.fillStyle = looks.beacon;
          c.fillRect(l.x(tip, z) - 0.9, l.y(tip, z) - 0.9, 1.8, 1.8);
        }
      }

      if (field) {
        // one plane at a time: down the field's own line, a wait, and away over the far edge
        const u = wrap(t, 74);
        const f = u < 30 ? 1 - u / 30 : u > 44 ? (u - 44) / 30 : 0;
        const dir = u < 30 ? 1 : -1;
        const a = (field.angle * Math.PI) / 180;
        const run = f * f * 1300;
        const side: Pt = [field.pos[0] - Math.sin(a) * 62, field.pos[1] + Math.cos(a) * 62];
        const p: Pt = [side[0] + Math.cos(a) * run * dir, side[1] + Math.sin(a) * run * dir];
        const z = Math.min(380, run * 0.3);
        const aim = a + (u < 30 ? Math.PI : dir < 0 ? Math.PI : 0);
        const size = 17 * k;
        const jet = (x: number, y: number, colour: string, alpha: number, s: number) => {
          c.save();
          c.translate(x, y);
          c.rotate(aim);
          c.scale(s, s);
          c.globalAlpha = alpha;
          c.fillStyle = colour;
          c.beginPath();
          c.ellipse(0, 0, 1, 0.13, 0, 0, 6.284);
          c.moveTo(0.28, 0);
          c.lineTo(-0.34, 0.96);
          c.lineTo(-0.5, 0.96);
          c.lineTo(-0.16, 0);
          c.lineTo(-0.5, -0.96);
          c.lineTo(-0.34, -0.96);
          c.moveTo(-0.7, 0);
          c.lineTo(-1, 0.36);
          c.lineTo(-1.08, 0.36);
          c.lineTo(-0.92, 0);
          c.lineTo(-1.08, -0.36);
          c.lineTo(-1, -0.36);
          c.fill();
          c.restore();
        };
        if (!dark) jet(l.x([p[0] + z * 0.5, p[1] + z * 0.37]), l.y([p[0] + z * 0.5, p[1] + z * 0.37]), look.shadow, 0.2, size);
        const x = l.x(p, z);
        const y = l.y(p, z);
        jet(x, y, dark ? look["mark-roof"] : look.car, 1, size * (1 + z / 900));
        if (dark) {
          c.fillStyle = Math.sin(t * 6) > 0.6 ? looks.lampWhite : looks.beacon;
          c.fillRect(x - 1, y - 1, 2, 2);
        }
      }

      for (const z of city.citizens) {
        const p = at(z.id, t);
        if (!p) continue;
        const x = l.x(p);
        const y = l.y(p);
        if (!seen(x, y)) continue;
        if (halo?.colour !== looks.citizen) halo = { colour: looks.citizen, el: pool(looks.citizen) };
        const r = Math.max(1.8, 2.6 * Math.sqrt(k));
        c.globalAlpha = dark ? 0.9 : 0.5;
        c.drawImage(halo.el, x - r * 5, y - r * 5, r * 10, r * 10);
        c.globalAlpha = 1;
        c.beginPath();
        c.arc(x, y, r + 1, 0, 6.284);
        c.fillStyle = looks.ring;
        c.fill();
        c.beginPath();
        c.arc(x, y, r, 0, 6.284);
        c.fillStyle = looks.citizen;
        c.fill();
      }

      // clouds, below the plane and over the town; close to, you are under them
      const thick = Math.max(0, Math.min(1, 1.9 - k * (CITY_W / v.w) * 0.9));
      if (thick > 0.02) {
        for (const s of clouds) {
          const p: Pt = [wrap(s.x + t * 5, 2300) - 350, s.y + Math.sin(t / 90 + s.s * 9) * 24];
          const cast: Pt = [p[0] + 118, p[1] + 88];
          const [w, h] = [CLOUD_W * s.s * k, CLOUD_H * s.s * k];
          if (!dark) {
            c.globalAlpha = thick * 0.13;
            c.drawImage(cloud(s, looks.day.shadow), l.x(cast) - w / 2, l.y(cast) - h / 2, w, h);
          }
          c.globalAlpha = thick * (dark ? 0.05 : 0.62);
          c.drawImage(cloud(s, looks.cloud), l.x(p, 230) - w / 2, l.y(p, 230) - h / 2, w, h);
        }
        c.globalAlpha = 1;
      }
    },
  };
}

/** a cloud, or the shade it casts: its puffs run together into one soft shape, painted once a colour and stamped */
const CLOUD_W = 460;
const CLOUD_H = 300;
interface Cloud {
  x: number;
  y: number;
  s: number;
  puffs: number[][];
  art: Map<string, HTMLCanvasElement>;
}
function cloud(s: Cloud, colour: string): HTMLCanvasElement {
  let el = s.art.get(colour);
  if (!el) {
    if (s.art.size > 3) s.art.clear(); // a change of colours
    el = document.createElement("canvas");
    el.width = CLOUD_W / 2;
    el.height = CLOUD_H / 2;
    const c = el.getContext("2d")!;
    c.scale(0.5, 0.5);
    c.globalAlpha = 0.17;
    for (const [px, py, r] of s.puffs) {
      const [x, y] = [CLOUD_W / 2 + px, CLOUD_H / 2 + py];
      const g = c.createRadialGradient(x, y, r * 0.1, x, y, r);
      g.addColorStop(0, "black");
      g.addColorStop(1, "transparent");
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    tint(c, colour);
    s.art.set(colour, el);
  }
  return el;
}

// ---------- the clock ----------

const FPS = 24;
const plates = new Set<(t: number) => void>();
let raf = 0;
let last = 0;
const began = typeof performance === "undefined" ? 0 : performance.now();
/** seconds on the cities' clock */
export const cityNow = () => 1000 + (performance.now() - began) / 1000;
function tick(now: number) {
  raf = plates.size ? requestAnimationFrame(tick) : 0;
  if (now - last < 1000 / FPS - 3) return;
  last = now;
  const t = cityNow();
  for (const p of plates) p(t);
}
/** be called at each frame of the cities' clock; returns the way to stop */
export function onCityClock(fn: (t: number) => void): () => void {
  plates.add(fn);
  if (!raf) raf = requestAnimationFrame(tick);
  return () => void plates.delete(fn);
}
export const stillMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

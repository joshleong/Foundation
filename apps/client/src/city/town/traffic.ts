/**
 * What drives in a town. A car has a bay of its own to stand in and goes from there by the roads there are, on the right
 * hand, to its other bay or out of town and back; one that comes from elsewhere passes through. A train belongs to the
 * way between two towns' stations: it stands at one, runs out along the track, over the way between, and in at the other.
 *
 * All of it is worked out from the clock, so everyone who looks sees the same. Only a car's waiting is its own: it holds
 * back for whoever is in front of it, and makes up the time.
 */
import { baysOf, beside, lineLength, nearestOnLine, parkingOf, pointAlong, roadsOf, TOWN_H, TOWN_W, townDice, type Bay, type City, type Pt } from "@foundation/protocol";
import { hash } from "../plan";
import { TRACK_AT } from "./streets";
import { netOn, route } from "./walk";
import { TRAIN, type Wheels } from "./wheels";

/** from a road's middle to the middle of a lane */
export const LANE = 1.35;
/** metres a second, in town */
const PACE = 7.5;
const PULL = 1.8;

export interface Rolling {
  kind: Wheels;
  p: Pt;
  /** the way it heads, radians from east towards south */
  a: number;
  /** its lamps are lit */
  going: boolean;
}
interface Pose {
  t: number;
  p: Pt;
  a: number;
}
interface Leg {
  poses: Pose[];
  drive: number;
  stay: number;
  begins: number;
  /** it stands in a bay when it is there, or has left the town */
  bay: Bay | null;
}
interface Car {
  kind: Wheels;
  legs: Leg[];
  total: number;
  off: number;
  /** seconds it is behind its time, and how fast its time runs now */
  lag: number;
  ease: number;
  waited: number;
}
type Stop = { id: string; bay: Bay | null };

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const unit = (a: Pt, b: Pt): Pt => {
  const d = dist(a, b) || 1;
  return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
};
const bend = (a: Pt, c: Pt, b: Pt, n = 10): Pt[] => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n;
  return [(1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t * t * b[1]];
});
/** a line with its corners rounded, as one drives them */
function rounded(l: readonly Pt[], r: number): Pt[] {
  const out: Pt[] = [l[0]];
  for (let i = 1; i < l.length - 1; i++) {
    const [a, b, c] = [l[i - 1], l[i], l[i + 1]];
    const [u, v] = [unit(a, b), unit(b, c)];
    if (u[0] * v[0] + u[1] * v[1] > 0.995) {
      out.push(b);
      continue;
    }
    const cut = Math.min(r, dist(a, b) * 0.48, dist(b, c) * 0.48);
    out.push(...bend([b[0] - u[0] * cut, b[1] - u[1] * cut], b, [b[0] + v[0] * cut, b[1] + v[1] * cut], 6));
  }
  out.push(l[l.length - 1]);
  return out;
}
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
/** a line driven: when it is where, no faster than its bends allow. `back`: tail first */
function driven(line: readonly Pt[], from: number, to: number, fast: number, back = false): Pose[] {
  const len = lineLength(line);
  const n = Math.max(2, Math.ceil(len / 0.5));
  const at = Array.from({ length: n + 1 }, (_, i) => pointAlong(line, (i / n) * len));
  const way = at.map((_, i) => {
    const [q, r] = [at[Math.max(0, i - 1)].p, at[Math.min(n, i + 1)].p];
    return Math.atan2(r[1] - q[1], r[0] - q[0]) + (back ? Math.PI : 0);
  });
  const step = len / n;
  const v = way.map((_, i) => {
    const k = Math.abs(turnTo(way[Math.max(0, i - 2)], way[Math.min(n, i + 2)])) / (4 * step);
    return Math.min(fast, Math.sqrt(2.4 / Math.max(1e-3, k)));
  });
  v[0] = Math.min(v[0], from);
  v[n] = Math.min(v[n], to);
  for (let i = 1; i <= n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * PULL * step));
  for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * PULL * step));
  let t = 0;
  return at.map(({ p }, i) => {
    if (i) t += (2 * step) / Math.max(0.25, v[i] + v[i - 1]);
    return { t, p, a: way[i] };
  });
}
const after = (a: Pose[], b: Pose[], wait = 0): Pose[] => [...a, ...b.map((p) => ({ ...p, t: p.t + a[a.length - 1].t + wait }))];

export interface Traffic {
  /** everything on wheels now; `inWay`: who else is on the road. Asked again and again with a clock that goes on */
  at(t: number, inWay?: readonly Pt[]): Rolling[];
}

export function trafficOf(c: City): Traffic {
  const roads = roadsOf(c.streets);
  const roll = townDice(hash(`${c.id}:cars`));
  const lines = roads.map((r) => r.line);
  const bays = parkingOf(c).flatMap((l, n) => baysOf(l).map((bay, i) => ({ id: `bay${n}.${i}`, lot: n, bay })));
  const cars: Car[] = [];
  const standing: Rolling[] = [];
  if (lines.length) {
    const middle = (p: Pt): Pt => lines.map((l) => nearestOnLine(p, l)).sort((a, b) => a.d - b.d)[0].p;
    const outs = lines.flatMap((l) => [l[0], l[l.length - 1]]).filter((p) => Math.min(p[0], p[1], TOWN_W - p[0], TOWN_H - p[1]) < 7).map((p, i) => ({ id: `out${i}`, p }));
    const net = netOn(lines, [...bays.map(({ id, bay }) => [id, [middle(bay.mouth), middle(bay.mouth)]] as const), ...outs.map(({ id, p }) => [id, [p, p]] as const)]);
    const go = (from: Stop, to: Stop): Pose[] | null => {
      const [a, b] = [net.door.get(from.id), net.door.get(to.id)];
      const mid = a !== undefined && b !== undefined && a !== b && route(net, a, b);
      const way = mid && mid.filter((p, i) => !i || dist(p, mid[i - 1]) > 0.3);
      if (!way || way.length < 2 || lineLength(way) < 14) return null;
      let lane = rounded(beside(way, -LANE), 4.5);
      let begun: Pose[] | null = null;
      if (from.bay) {
        // out tail first, until it stands in its lane the way it is going
        const u = unit(lane[0], lane[1]);
        const start: Pt = [lane[0][0] - u[0] * 3.4, lane[0][1] - u[1] * 3.4];
        begun = driven(bend(from.bay.p, lane[0], start, 16), 0, 0, 1.7, true);
        lane = [start, ...lane];
      }
      if (to.bay) {
        const last = lane[lane.length - 1];
        const u = unit(lane[lane.length - 2], last);
        let left = 4.4;
        while (lane.length > 2 && dist(lane[lane.length - 2], last) < left) lane.splice(lane.length - 2, 1);
        left = Math.min(left, dist(lane[lane.length - 2], last) * 0.9);
        const turn: Pt = [last[0] - u[0] * left, last[1] - u[1] * left];
        lane = [...lane.slice(0, -1), ...bend(turn, last, to.bay.p, 14)];
      }
      const run = driven(lane, begun ? 0 : PACE, to.bay ? 0 : PACE, PACE);
      return begun ? after(begun, run, 0.7) : run;
    };
    const tour = (kind: Wheels, stops: Stop[], stay: (s: Stop) => number) => {
      const legs: Leg[] = [];
      let total = 0;
      for (const [i, to] of stops.entries()) {
        const poses = go(stops[(i + stops.length - 1) % stops.length], to);
        if (!poses) return false;
        const drive = poses[poses.length - 1].t;
        const wait = stay(to);
        legs.push({ poses, drive, stay: wait, begins: total, bay: to.bay });
        total += drive + wait;
      }
      cars.push({ kind, legs, total, off: roll() * total, lag: 0, ease: 1, waited: 0 });
      return true;
    };
    const kinds: Wheels[] = ["pale", "grey", "dark"];
    const some = <T>(l: readonly T[]) => l[Math.min(l.length - 1, Math.floor(roll() * l.length))];
    const free = [...bays].sort(() => roll() - 0.5);
    const long = (s: Stop) => (s.bay ? 24 + roll() * 60 : 14 + roll() * 40);
    // about town, from one's own bay to another
    for (let i = 0; i < 4 && free.length > 6; i++) {
      const a = free.pop()!;
      const n = free.findIndex((x) => x.lot !== a.lot);
      if (n < 0) break;
      const [b] = free.splice(n, 1);
      if (!tour(some(kinds), [a, b], long)) free.unshift(a, b);
    }
    // out of town and home again
    for (let i = 0; i < 4 && free.length > 4 && outs.length; i++) {
      const a = free.pop()!;
      if (!tour(some(kinds), [{ id: some(outs).id, bay: null }, a], long)) free.unshift(a);
    }
    // passing through
    for (let i = 0; i < 4 && outs.length > 1; i++) {
      const a = some(outs);
      const b = some(outs.filter((o) => o !== a));
      tour(some(kinds), [{ id: b.id, bay: null }, { id: a.id, bay: null }], () => 8 + roll() * 30);
    }
    for (const x of free) if (roll() > 0.5) standing.push({ kind: some(kinds), p: x.bay.p, a: x.bay.a, going: false });
  }
  const pose = (car: Car, t: number): { rolling: Rolling | null; free: boolean } => {
    const u = (((t + car.off) % car.total) + car.total) % car.total;
    let i = car.legs.length - 1;
    while (i > 0 && car.legs[i].begins > u) i--;
    const leg = car.legs[i];
    const s = u - leg.begins;
    if (s >= leg.drive) return { rolling: leg.bay && { kind: car.kind, p: leg.bay.p, a: leg.bay.a, going: false }, free: true };
    let [lo, hi] = [0, leg.poses.length - 1];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (leg.poses[mid].t <= s) lo = mid;
      else hi = mid;
    }
    const [a, b] = [leg.poses[lo], leg.poses[hi]];
    const f = Math.max(0, Math.min(1, (s - a.t) / (b.t - a.t || 1)));
    return { rolling: { kind: car.kind, p: [a.p[0] + (b.p[0] - a.p[0]) * f, a.p[1] + (b.p[1] - a.p[1]) * f], a: a.a + turnTo(a.a, b.a) * f, going: true }, free: false };
  };
  let last = -1;
  return {
    at(t, inWay = []) {
      const dt = t - last;
      const fresh = last < 0 || dt < 0 || dt > 2;
      last = t;
      const now = cars.map((car) => {
        if (fresh) Object.assign(car, { lag: 0, ease: 1, waited: 0 });
        return { car, ...pose(car, t - car.lag) };
      });
      if (!fresh)
        for (const { car, rolling: me, free } of now) {
          if (!me || free) {
            // in its bay, or away: the time it lost is made up
            car.lag = Math.max(0, car.lag - dt * 2);
            continue;
          }
          const h: Pt = [Math.cos(me.a), Math.sin(me.a)];
          const held = (q: Pt, near: number, far: number, side: number) => {
            const [x, y] = [q[0] - me.p[0], q[1] - me.p[1]];
            const ahead = x * h[0] + y * h[1];
            return ahead > near && ahead < far && Math.abs(x * h[1] - y * h[0]) < side;
          };
          const stop = inWay.some((q) => held(q, 1.2, 6.2, 1.7)) || now.some((o) => o.car !== car && o.rolling?.going && Math.cos(o.rolling.a - me.a) > -0.3 && held(o.rolling.p, 1, 7.6, 1.6));
          car.waited = stop ? car.waited + dt : Math.max(0, car.waited - dt * 3);
          // no one waits for ever: two who hold each other up go on
          const target = stop && car.waited < 9 ? 0 : 1;
          car.ease += Math.max(-dt * 3.2, Math.min(dt * 1.4, target - car.ease));
          car.lag = Math.max(0, car.lag + dt * (1 - car.ease) - (car.ease === 1 ? dt * 0.12 : 0));
        }
      return [...standing, ...now.flatMap(({ rolling }) => (rolling ? [rolling] : []))];
    },
  };
}

// ---------- trains ----------

const CRUISE = 26;
const HASTE = 2.6;
/** how long it stands at a station */
export const DWELL = 15;

export type Side = "e" | "w";
/** a town's railway: the line of its track towards a side, from where its station's trains stand to the edge */
export function railOf(c: City, side: Side): { line: Pt[]; length: number } | null {
  const track = c.streets.find((s) => s.kind === "track" && s.line.length > 1);
  const hall = c.buildings.find((b) => b.kind === "station");
  if (!track || !hall) return null;
  const east = track.line[0][0] < track.line[track.line.length - 1][0] ? track.line : [...track.line].reverse();
  // one track for each side, so two trains never meet: the southern for what goes east
  const mine = beside(east, side === "e" ? -TRACK_AT : TRACK_AT);
  const on = nearestOnLine(hall.pos, mine).p;
  const line = side === "e" ? [on, ...mine.filter((p) => p[0] > on[0] + 0.5)] : [on, ...mine.filter((p) => p[0] < on[0] - 0.5).reverse()];
  return line.length > 1 ? { line, length: lineLength(line) } : null;
}
/** a train's whole way: out of one town, over the ground between, and into the other, metres */
export interface Run {
  a: number;
  between: number;
  b: number;
}
/** how far along its whole way the middle of a train is, and whether it is running */
export function trainAt(way: string, run: Run, t: number): { s: number; going: boolean } {
  const far = run.a + run.between + run.b;
  const top = Math.min(CRUISE, Math.sqrt(far * HASTE));
  const pull = (top * top) / (2 * HASTE);
  const ramp = top / HASTE;
  const drive = 2 * ramp + (far - 2 * pull) / top;
  const total = 2 * (drive + DWELL);
  const u = (((t + (hash(way) % 1000)) % total) + total) % total;
  const back = u >= total / 2;
  const v = (back ? u - total / 2 : u) - DWELL;
  const s = v <= 0 ? 0 : v < ramp ? (HASTE * v * v) / 2 : v < drive - ramp ? pull + top * (v - ramp) : far - (HASTE * Math.max(0, drive - v) ** 2) / 2;
  return { s: back ? far - s : s, going: v > 0 };
}
/** each car of a train whose middle is at `s`: how far along it is, and which way its nose points (1 on, -1 back, 0 neither) */
export const coaches = (s: number) => Array.from({ length: TRAIN.cars }, (_, i) => {
  const k = i - (TRAIN.cars - 1) / 2;
  return { s: s + k * TRAIN.long, nose: (i === 0 ? -1 : i === TRAIN.cars - 1 ? 1 : 0) as -1 | 0 | 1 };
});

/** the ways that run now, as the grid lays them (ways.tsx): a town's own trains are seen by them */
const runs = new Map<string, { run: Run; from: string; to: string; sides: [Side, Side] }>();
export const setRun = (way: string, r: { run: Run; from: string; to: string; sides: [Side, Side] } | null) => void (r ? runs.set(way, r) : runs.delete(way));
export const runOf = (way: string) => runs.get(way);

/** what stands and runs on a town's own tracks. With no way to anywhere, one train waits at the station */
export function trainsOf(c: City): (t: number) => Rolling[] {
  const rails = { e: railOf(c, "e"), w: railOf(c, "w") };
  const put = (side: Side, s: number, going: boolean): Rolling[] => {
    const rail = rails[side];
    if (!rail) return [];
    return coaches(s).flatMap((q) => {
      if (q.s > rail.length + 1) return [];
      // behind where it stands the track goes straight on
      const { p, dir } = pointAlong(rail.line, Math.max(0, q.s));
      const at: Pt = q.s < 0 ? [p[0] + dir[0] * q.s, p[1] + dir[1] * q.s] : p;
      const a = Math.atan2(dir[1], dir[0]) + (q.nose < 0 ? Math.PI : 0);
      return [{ kind: q.nose ? ("end" as const) : ("middle" as const), p: at, a, going }];
    });
  };
  return (t) => {
    if (!rails.e && !rails.w) return [];
    const mine = [...runs].filter(([, r]) => r.from === c.id || r.to === c.id).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    if (!mine.length) return put("e", 0, false);
    const taken = new Set<Side>();
    return mine.flatMap(([way, r]) => {
      const first = r.from === c.id;
      const side = r.sides[first ? 0 : 1];
      // a side has one track: the first way over it has it
      if (taken.has(side)) return [];
      taken.add(side);
      const { s, going } = trainAt(way, r.run, t);
      return put(side, first ? s : r.run.a + r.run.between + r.run.b - s, going);
    });
  };
}

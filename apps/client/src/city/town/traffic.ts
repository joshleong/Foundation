/**
 * What runs in a town and between towns. A train belongs to the railway between two stations: it stands at one, runs out
 * along the track, over the way between, and in at the other. A pod belongs to a road between two towns: a small bus with
 * no driver and no front, it stands at the stop near the one's edge with its doors open, and goes to the other's. Where a
 * road and a town's railway cross, a barrier comes down before the train and the pods wait behind it.
 *
 * All of it is worked out from the clock, so everyone who looks sees the same. Only a pod's waiting is its own: it holds
 * back for a barrier or for the one in front, and makes up the time.
 */
import { deepOf, lineLength, pointAlong, ROAD, spursOf, type City, type Pt, type Spur } from "@foundation/protocol";
import { hash } from "../plan";
import { trackOf } from "./streets";
import { POD, TRAIN, type Wheels } from "./wheels";

/** from a road's middle to the middle of a lane */
export const LANE = 0.98;

export interface Rolling {
  kind: Wheels;
  p: Pt;
  /** how high the ground is under it: a bridge's */
  z?: number;
  /** the way it heads, radians from east towards south */
  a: number;
  /** its lamps are lit */
  going: boolean;
}
/** a whole way: out of one town, over the ground between, and into the other, metres */
export interface Run {
  a: number;
  between: number;
  b: number;
}
const lengthOf = (r: Run) => r.a + r.between + r.b;
const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const soft = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));

interface Gait {
  cruise: number;
  haste: number;
  dwell: number;
}
/** from a standstill to a standstill over so many metres: how long it takes, and how far it has come after so many seconds */
function trip(far: number, { cruise, haste }: Gait) {
  const top = Math.min(cruise, Math.sqrt(far * haste));
  const pull = (top * top) / (2 * haste);
  const ramp = top / haste;
  const drive = 2 * ramp + (far - 2 * pull) / top;
  return { drive, at: (v: number) => (v <= 0 ? 0 : v < ramp ? (haste * v * v) / 2 : v < drive - ramp ? pull + top * (v - ramp) : far - (haste * Math.max(0, drive - v) ** 2) / 2) };
}
const wrap = (t: number, n: number) => ((t % n) + n) % n;
/** there, a stand, back again, a stand: where on its way at `u`, which way it goes, and how long it has stood or until it stands no more */
function shuttle(far: number, gait: Gait, t: number) {
  const { drive, at } = trip(far, gait);
  const half = drive + gait.dwell;
  const u = wrap(t, 2 * half);
  const back = u >= half;
  const v = (back ? u - half : u) - gait.dwell;
  return { s: back ? far - at(v) : at(v), dir: (back ? -1 : 1) as 1 | -1, going: v > 0, stood: v > 0 ? 0 : v + gait.dwell, left: v > 0 ? 0 : -v };
}

// ---------- trains ----------

/** how long it stands at a station */
export const DWELL = 15;
const RAIL: Gait = { cruise: 26, haste: 2.6, dwell: DWELL };

export type Side = "e" | "w";
/** a town's railway: the line of its track towards a side, from where its station's trains stand to the edge */
export function railOf(c: City, side: Side): { line: Pt[]; length: number } | null {
  const line = trackOf(c, side);
  return line && { line, length: lineLength(line) };
}
/** how far along its whole way the middle of a train is, and whether it is running */
export function trainAt(way: string, run: Run, t: number): { s: number; going: boolean } {
  const { s, going } = shuttle(lengthOf(run), RAIL, t + (hash(way) % 1000));
  return { s, going };
}
/** each car of a train whose middle is at `s`: how far along it is, and which way its nose points (1 on, -1 back, 0 neither) */
export const coaches = (s: number) => Array.from({ length: TRAIN.cars }, (_, i) => {
  const k = i - (TRAIN.cars - 1) / 2;
  return { s: s + k * TRAIN.long, nose: (i === 0 ? -1 : i === TRAIN.cars - 1 ? 1 : 0) as -1 | 0 | 1 };
});

/** a way that runs now, as the grid lays it (ways.tsx): the two towns' own trains and pods are seen by it */
export interface Running {
  way: "rail" | "highway";
  run: Run;
  from: string;
  to: string;
  /** how it leaves each: the side its railway goes, or the road (Spur.key) */
  by: [string, string];
}
const runs = new Map<string, Running>();
export const setRun = (way: string, r: Running | null) => void (r ? runs.set(way, r) : runs.delete(way));
/** a way that is gone, or no longer runs between two towns, has nothing on it */
export function onlyRuns(ways: ReadonlySet<string>) {
  for (const id of runs.keys()) if (!ways.has(id)) {
    runs.delete(id);
    holds.delete(id);
  }
}
export const runOf = (way: string) => runs.get(way);
const runsAt = (c: City, way: Running["way"]) => [...runs].filter(([, r]) => r.way === way && (r.from === c.id || r.to === c.id)).sort((a, b) => (a[0] < b[0] ? -1 : 1));

/** how far within a town a way draws what runs on it itself (between.ts HAND); nought where it does not */
export type Taken = (way: string) => number;
/** what stands and runs on a town's own tracks. With no way to anywhere, one train waits at the station */
export function trainsOf(c: City): (t: number, taken?: Taken) => Rolling[] {
  const rails = { e: railOf(c, "e"), w: railOf(c, "w") };
  const put = (side: Side, s: number, going: boolean, far = Infinity): Rolling[] => {
    const rail = rails[side];
    if (!rail) return [];
    return coaches(s).flatMap((q) => {
      if (q.s > Math.min(far, rail.length + 1)) return [];
      // behind where it stands the track goes straight on
      const { p, dir } = pointAlong(rail.line, Math.max(0, q.s));
      const at: Pt = q.s < 0 ? [p[0] + dir[0] * q.s, p[1] + dir[1] * q.s] : p;
      const a = Math.atan2(dir[1], dir[0]) + (q.nose < 0 ? Math.PI : 0);
      return [{ kind: q.nose ? ("end" as const) : ("middle" as const), p: at, a, going }];
    });
  };
  return (t, handed) => {
    if (!rails.e && !rails.w) return [];
    const mine = runsAt(c, "rail");
    if (!mine.length) return put("e", 0, false);
    const taken = new Set<string>();
    return mine.flatMap(([way, r]) => {
      const first = r.from === c.id;
      const side = r.by[first ? 0 : 1] as Side;
      // a side has one track: the first way over it has it
      if (taken.has(side)) return [];
      taken.add(side);
      const { s, going } = trainAt(way, r.run, t);
      // past where the way takes over, the way draws it
      return put(side, first ? s : lengthOf(r.run) - s, going, (first ? r.run.a : r.run.b) - (handed?.(way) ?? 0));
    });
  };
}

// ---------- barriers ----------

export interface Barrier {
  /** the road it stands on, and how far from the town's edge the railway is there */
  key: string;
  s: number;
  p: Pt;
  /** the way the road goes in */
  a: number;
  /** 0 up, 1 down */
  shut: (t: number) => number;
}
/** a barrier is down from this long before a train is there until it has passed, seconds */
const WARNED = 6;
/** and this near to where they cross, metres from a coach's middle */
const CLOSE = TRAIN.long / 2 + 3.5;
/** where a town's roads and its railway cross */
const barred = new WeakMap<City, Barrier[]>();
export function barriersOf(c: City): Barrier[] {
  let had = barred.get(c);
  if (!had) barred.set(c, (had = across(c)));
  return had;
}
function across(c: City): Barrier[] {
  const trains = trainsOf(c);
  return spursOf(c.streets, deepOf(c)).flatMap((r) => {
    if (r.track === null) return [];
    const { p, dir } = pointAlong(r.line, r.track);
    return [barrier({ key: r.key, s: r.track, p, a: Math.atan2(dir[1], dir[0]) }, (t) => trains(t).some((x) => Math.hypot(x.p[0] - p[0], x.p[1] - p[1]) < CLOSE))];
  });
}
/** is a train at a place now */
export type Near = (t: number) => boolean;
/** so far along a town's own track towards a side */
export function nearOnTrack(c: City, side: Side, s: number): Near {
  const rail = railOf(c, side);
  if (!rail) return () => false;
  const { p } = pointAlong(rail.line, s);
  const trains = trainsOf(c);
  return (t) => trains(t).some((x) => Math.hypot(x.p[0] - p[0], x.p[1] - p[1]) < CLOSE);
}
/** and on a railway between two towns, that part of the way from the one to the other */
export const nearOnWay = (way: string, part: number): Near => (t) => {
  const run = runs.get(way)?.run;
  return Boolean(run) && coaches(trainAt(way, run!, t).s).some((c) => Math.abs(c.s - run!.a - run!.between * part) < CLOSE);
};
/** down in good time before a train, and up again after it */
export function barrier(at: Omit<Barrier, "shut">, near: Near): Barrier {
  const held = (t: number) => {
    for (let k = 0; k <= WARNED; k += 0.5) if (near(t + k)) return 1;
    return 0;
  };
  let had = { t: Number.NaN, v: 0 };
  return {
    ...at,
    shut: (t) => {
      if (had.t !== t) had = { t, v: (held(t) + held(t - 0.4) + held(t - 0.8)) / 3 };
      return had.v;
    },
  };
}
/** a barrier's two arms, one for whoever comes from each side */
export const arms = (b: Barrier, t: number): Rolling[] => {
  const v = b.shut(t);
  const kind: Wheels = v > 0.9 ? "down" : v > 0.1 ? "lifting" : "up";
  const [u, n]: [Pt, Pt] = [[Math.cos(b.a), Math.sin(b.a)], [-Math.sin(b.a), Math.cos(b.a)]];
  // each stands on the right of the lane it closes, before the rails, its arm over the lane
  return [1, -1].map((k) => ({ kind, p: [b.p[0] - u[0] * k * 5.6 + n[0] * k * 2.5, b.p[1] - u[1] * k * 5.6 + n[1] * k * 2.5], a: b.a + (k > 0 ? -Math.PI / 2 : Math.PI / 2), going: false }));
};

// ---------- pods ----------

/** how far from the end of its stop a pod stands */
const STAND = ROAD.stop.long / 2;
const POD_GAIT: Gait = { cruise: 9.5, haste: 1.25, dwell: 17 };
/** seconds between one pod leaving a stop and the next one coming to it */
const APART = 9;
export interface PodAt {
  /** along the whole way, from where it stands in the one town */
  s: number;
  dir: 1 | -1;
  going: boolean;
  kind: "pod" | "ajar" | "open";
}
/** its doors: a moment after it has come to stand they slide open, and close before it goes */
const doors = (stood: number, left: number): PodAt["kind"] => {
  const v = Math.min(stood - 1, left - 1.2);
  return v < 0 ? "pod" : v < 0.6 ? "ajar" : "open";
};
interface Fleet {
  run: Run;
  n: number;
  lag: number[];
  ease: number[];
  t: number;
  now: PodAt[];
}
const fleets = new Map<string, Fleet>();
/** where a pod may have to wait: this far along, while it is shut */
export interface Hold {
  s: number;
  shut: (t: number) => number;
}
const holds = new Map<string, Hold[]>();
/** the barriers on a way's two roads in, told by whoever lays it */
export const setHolds = (way: string, l: Hold[]) => void holds.set(way, l);

/** every pod on a way now. Asked by the way and by both its towns, and worked out once a moment */
export function podsOn(way: string, run: Run, t: number): PodAt[] {
  const far = lengthOf(run);
  let f = fleets.get(way);
  if (!f || Math.abs(lengthOf(f.run) - far) > 0.5) {
    const loop = 2 * (trip(far, POD_GAIT).drive + POD_GAIT.dwell);
    const n = clamp(Math.floor(loop / (POD_GAIT.dwell + APART)), 1, 6);
    fleets.set(way, (f = { run, n, lag: Array(n).fill(0), ease: Array(n).fill(1), t: Number.NaN, now: [] }));
  }
  // the town and the way ask in one frame, a hair apart
  if (Math.abs(t - f.t) < 0.008) return f.now;
  const loop = 2 * (trip(far, POD_GAIT).drive + POD_GAIT.dwell);
  const dt = t - f.t;
  // a view that was away, or has just come, starts from the clock
  const fresh = !(dt >= 0 && dt <= 2);
  f.t = t;
  if (fresh) {
    f.lag.fill(0);
    f.ease.fill(1);
  }
  const all = f.lag.map((lag, i) => shuttle(far, POD_GAIT, t - lag + (hash(way) % 1000) + (i * loop) / f.n));
  if (!fresh)
    all.forEach((me, i) => {
      if (!me.going) {
        // it stands a little less long, and is on time again
        f.lag[i] = Math.max(0, f.lag[i] - (me.stood > 4 && me.left > 3 ? dt * 0.8 : 0));
        f.ease[i] = 1;
        return;
      }
      const ahead = (s: number) => (s - me.s) * me.dir;
      const stopped = (holds.get(way) ?? []).some((h) => h.shut(t) > 0 && ahead(h.s) > 8.6 && ahead(h.s) < 19);
      const end = me.dir > 0 ? far : 0;
      const follows = all.some((o, j) => {
        if (j === i) return false;
        // whoever still stands where it is going, or is only just off, has the stop
        if (Math.abs(o.s - end) < 9 && ahead(end) < 20 && ahead(end) > 13 && !(o.going && o.dir === me.dir)) return true;
        return o.going && o.dir === me.dir && ahead(o.s) > 0 && ahead(o.s) < POD.long + 5;
      });
      const to = stopped || follows ? 0 : 1;
      f.ease[i] += clamp(to - f.ease[i], -dt * 1.5, dt * 0.8);
      f.lag[i] = Math.max(0, f.lag[i] + dt * (1 - f.ease[i]) - (f.ease[i] === 1 ? dt * 0.1 : 0));
    });
  return (f.now = all.map((x) => ({ s: x.s, dir: x.dir, going: x.going, kind: x.going ? "pod" : doors(x.stood, x.left) })));
}
/** how far to the side of a road's middle a pod drives: in its lane, and in the middle where it stands (`off`: beside another way's) */
export const swerve = (p: Pick<PodAt, "s" | "dir">, run: Run, off: [number, number] = [0, 0]): number => {
  const far = lengthOf(run);
  const near = Math.min(p.s, far - p.s);
  const f = soft((near - 2) / 13);
  return LANE * p.dir * f + (p.s < far / 2 ? off[0] : -off[1]) * (1 - f);
};
/** a road in, as a way's pods use it: how long it is from where they stand to where the grid takes it up */
export const reachOf = (spur: Spur, inner: number) => lineLength(spur.line) - STAND - inner;

export interface Traffic {
  /** everything on wheels now, and the barriers. Asked again and again with a clock that goes on */
  at(t: number, handed?: Taken): Rolling[];
}
export function trafficOf(c: City): Traffic {
  const trains = trainsOf(c);
  const spurs = spursOf(c.streets, deepOf(c));
  const barriers = barriersOf(c);
  return {
    at(t, handed) {
      const out: Rolling[] = [...trains(t, handed), ...barriers.flatMap((b) => arms(b, t))];
      const taken = new Map<string, number>();
      for (const [way, r] of runsAt(c, "highway")) {
        const first = r.from === c.id;
        const spur = spurs.find((x) => x.key === r.by[first ? 0 : 1]);
        if (!spur) continue;
        const len = lineLength(spur.line);
        const beside = taken.get(spur.key) ?? 0;
        taken.set(spur.key, beside + 1);
        const far = lengthOf(r.run);
        const here = first ? r.run.a : r.run.b;
        for (const pod of podsOn(way, r.run, t)) {
          const s = first ? pod.s : far - pod.s;
          if (s > here - (handed?.(way) ?? 0)) continue;
          // a spur's line runs in from the edge, and a pod's way out of it
          const { p, dir } = pointAlong(spur.line, len - STAND - s);
          const out2 = first ? pod.dir : -pod.dir;
          const w = swerve({ s, dir: out2 as 1 | -1 }, { a: here, between: far, b: 0 }) + (beside ? 1.9 * (1 - soft(s / 14)) : 0);
          out.push({ kind: pod.kind, p: [p[0] + dir[1] * w, p[1] - dir[0] * w], a: Math.atan2(-dir[1] * out2, -dir[0] * out2), going: pod.going });
        }
      }
      // a road no way takes has a pod waiting at its stop all the same
      for (const [i, spur] of spurs.entries()) {
        if (taken.has(spur.key)) continue;
        const { p, dir } = pointAlong(spur.line, lineLength(spur.line) - STAND);
        const u = wrap(t + i * 17 + (hash(c.id) % 40), 46);
        out.push({ kind: u < 26 ? doors(u, 26 - u) : "pod", p, a: Math.atan2(dir[1], dir[0]), going: false });
      }
      return out;
    },
  };
}

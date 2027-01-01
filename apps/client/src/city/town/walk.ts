/**
 * Where everyone in a town is, and where they are going. A citizen's day has its reasons: the home it sleeps in, the
 * building it works in, its friends' doors, the places it remembers, a seat under a tree. Between them it goes by the
 * paths and walks there are, in at the door; at a café it sits down outside. While a run of its is at work on the grid it goes to its place of work and stays.
 *
 * Pure, and a day is worked out from the clock, so everyone who looks sees the same people in the same places.
 */
import { cityFriends, deepOf, distToLine, doorOf, doorstep, footways, nearestOnLine, placeCitizen, spotIn, townDice, turned, type City, type CityBuilding, type Pt } from "@foundation/protocol";
import { hash } from "../plan";
import { cafeSeats } from "./forms";

/** metres a second: an easy walk, a little hurried so that it is seen to be one */
export const PACE = 1.8;

export interface Net {
  at: Pt[];
  next: Array<Array<{ to: number; d: number }>>;
  door: Map<string, number>;
}
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function crossing(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const [rx, ry, sx, sy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
  const k = rx * sy - ry * sx;
  if (Math.abs(k) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / k;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / k;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + rx * t, a[1] + ry * t] : null;
}

/** where people walk, as a net: its paths and its walks, and every door a knot */
export function netOf(c: City): Net {
  const foot = footways(c.streets, deepOf(c));
  const doors = c.buildings.flatMap((b) => {
    const step = b.form && doorstep(b, foot);
    return step ? [[b.id, step] as const] : [];
  });
  return netOn(foot, doors);
}
/** lines as a net: every bend and crossing a knot, and each place tied to the line it is nearest */
export function netOn(lines: readonly Pt[][], places: ReadonlyArray<readonly [string, readonly [Pt, Pt]]>): Net {
  const net: Net = { at: [], next: [], door: new Map() };
  const known = new Map<string, number>();
  const knot = (p: Pt): number => {
    const key = `${Math.round(p[0] * 5)},${Math.round(p[1] * 5)}`;
    let n = known.get(key);
    if (n === undefined) {
      n = net.at.push(p) - 1;
      net.next.push([]);
      known.set(key, n);
    }
    return n;
  };
  const tie = (a: number, b: number) => {
    if (a === b || net.next[a].some((x) => x.to === b)) return;
    const d = dist(net.at[a], net.at[b]);
    net.next[a].push({ to: b, d });
    net.next[b].push({ to: a, d });
  };
  // what else is on each line, as points of it
  const on: Pt[][] = lines.map((l) => [...l]);
  lines.forEach((l, i) =>
    lines.forEach((o, j) => {
      if (j <= i) return;
      for (let a = 1; a < l.length; a++)
        for (let b = 1; b < o.length; b++) {
          const p = crossing(l[a - 1], l[a], o[b - 1], o[b]);
          if (p) {
            on[i].push(p);
            on[j].push(p);
          }
        }
    }),
  );
  // an end that stops at another path joins it
  lines.forEach((l, i) => {
    for (const end of [l[0], l[l.length - 1]])
      lines.forEach((o, j) => {
        if (i === j) return;
        const q = nearestOnLine(end, o);
        if (q.d > 4) return;
        on[j].push(q.p);
        tie(knot(end), knot(q.p));
      });
  });
  for (const [id, step] of places) {
    const j = lines.reduce((best, l, i) => (distToLine(step[1], l) < distToLine(step[1], lines[best]) ? i : best), 0);
    on[j].push(step[1]);
    const door = knot(step[0]);
    net.door.set(id, door);
    tie(door, knot(step[1]));
  }
  lines.forEach((l, i) => {
    const far = (p: Pt) => {
      let run = 0;
      let best = { d: Infinity, s: 0 };
      for (let k = 1; k < l.length; k++) {
        const q = nearestOnLine(p, [l[k - 1], l[k]]);
        if (q.d < best.d - 1e-9) best = { d: q.d, s: run + dist(l[k - 1], q.p) };
        run += dist(l[k - 1], l[k]);
      }
      return best.s;
    };
    const closed = dist(l[0], l[l.length - 1]) < 0.3;
    const order = on[i].map((p, n) => ({ p, s: closed && n === l.length - 1 ? Infinity : far(p) })).sort((a, b) => a.s - b.s);
    for (let k = 1; k < order.length; k++) tie(knot(order[k - 1].p), knot(order[k].p));
  });
  return net;
}

/** the shortest way by the paths, or null */
export function route(net: Net, from: number, to: number): Pt[] | null {
  const far = net.at.map(() => Infinity);
  const back = net.at.map(() => -1);
  const done = net.at.map(() => false);
  far[from] = 0;
  for (;;) {
    let n = -1;
    for (let i = 0; i < far.length; i++) if (!done[i] && far[i] < Infinity && (n < 0 || far[i] < far[n])) n = i;
    if (n < 0) return null;
    if (n === to) break;
    done[n] = true;
    for (const e of net.next[n])
      if (far[n] + e.d < far[e.to]) {
        far[e.to] = far[n] + e.d;
        back[e.to] = n;
      }
  }
  const out: Pt[] = [];
  for (let n = to; n >= 0; n = back[n]) out.push(net.at[n]);
  return out.reverse();
}

const lengthOf = (l: readonly Pt[]) => l.reduce((s, p, i) => (i ? s + dist(l[i - 1], p) : 0), 0);
function along(l: readonly Pt[], s: number): { p: Pt; a: number; rest: Pt[] } {
  let run = 0;
  for (let i = 1; i < l.length; i++) {
    const d = dist(l[i - 1], l[i]);
    if (run + d >= s || i === l.length - 1) {
      const f = d ? Math.max(0, Math.min(1, (s - run) / d)) : 1;
      const p: Pt = [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * f, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * f];
      return { p, a: Math.atan2(l[i][1] - l[i - 1][1], l[i][0] - l[i - 1][0]), rest: [p, ...l.slice(i)] };
    }
    run += d;
  }
  return { p: l[0], a: 0, rest: [l[0]] };
}

export interface Where {
  p: Pt;
  /** the way it faces, radians from east towards south */
  a: number;
  walking: boolean;
  /** metres walked, for its stride */
  gone: number;
  /** the building it is at, or going to */
  place: string;
  /** what is left of its way */
  ahead: Pt[];
  /** it is inside, under a roof */
  indoors: boolean;
  /** it sits, at a café's table */
  sit?: boolean;
  /** seconds until it is there */
  left: number;
}
interface Leg {
  to: string;
  line: Pt[];
  walk: number;
  stay: number;
  begins: number;
}

export interface Walkers {
  ids: string[];
  at(id: string, t: number, busy?: boolean): Where | null;
}

/** everyone who lives here, on their way through the day */
export function walkersOf(c: City): Walkers {
  const net = netOf(c);
  const by = new Map(c.buildings.map((b) => [b.id, b]));
  const friends = cityFriends(c);
  const wells = c.buildings.filter((b) => b.form?.kind === "well");
  const cafes = c.buildings.filter((b) => b.form?.kind === "cafe");
  /** its chair at a café, and the way it looks from it; no two of the first sixteen share one */
  const chair = (b: CityBuilding, n: number): { p: Pt; a: number } | null => {
    if (b.form?.kind !== "cafe") return null;
    const l = cafeSeats(b.form);
    const s = l[(n * 5 + 1) % l.length];
    const [x, y] = turned(s.x, s.y, b.angle);
    return { p: [b.pos[0] + x, b.pos[1] + y], a: ((s.a + b.angle) * Math.PI) / 180 };
  };
  /** where this one stands once there */
  const stand = (b: CityBuilding, n: number): Pt | null => {
    const at = chair(b, n);
    if (at) return at.p;
    const s = spotIn(b);
    if (!s) return null;
    // no two on one spot
    const [x, y] = turned(((n * 7) % 5) * 0.75 - 1.5, (((n * 3) % 4) - 1.5) * 0.6, b.angle);
    return [s[0] + x, s[1] + y];
  };
  const go = (from: string, to: string, n: number): Pt[] | null => {
    const [a, b] = [net.door.get(from), net.door.get(to)];
    const mid = a !== undefined && b !== undefined && route(net, a, b);
    if (!mid) return null;
    const [s, e] = [stand(by.get(from)!, n), stand(by.get(to)!, n)];
    return [...(s ? [s] : inside(by.get(from)!)), ...mid, ...(e ? [e] : inside(by.get(to)!))];
  };
  const days = new Map<string, { legs: Leg[]; total: number; off: number; work: number; n: number }>();
  /** those who do not go about: in at their work, or side by side at its door */
  const still = new Map<string, Where>();
  const waiting = new Map<string, number>();
  let full = c;
  c.citizens.forEach((z, n) => {
    const at = z.stays && z.work ? by.get(z.work) : undefined;
    if (at) {
      const i = z.stays === "door" ? (waiting.get(at.id) ?? 0) : 0;
      if (z.stays === "door") waiting.set(at.id, i + 1);
      const o = doorOf(at);
      const [x, y] = turned((i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.9, 1.1, at.angle);
      still.set(z.id, { p: z.stays === "door" ? [o[0] + x, o[1] + y] : inside(at)[0], a: ((at.angle + 90) * Math.PI) / 180, walking: false, gone: 0, place: at.id, ahead: [], indoors: z.stays === "in", left: 0 });
      return;
    }
    // someone who came before homes were given has one here all the same
    const own = { ...(z.home && z.work ? {} : placeCitizen(full)), ...JSON.parse(JSON.stringify({ home: z.home, work: z.work })) } as { home?: string; work?: string };
    full = { ...full, citizens: full.citizens.map((x) => (x.id === z.id ? { ...x, ...own } : x)) };
    const home = own.home && net.door.has(own.home) ? own.home : [...net.door.keys()][n % Math.max(1, net.door.size)];
    const work = own.work && net.door.has(own.work) ? own.work : home;
    if (!home || !by.has(home)) return;
    const roll = townDice(hash(z.id));
    const others = [
      ...friends.filter((f) => f.a === z.id || f.b === z.id).slice(0, 2).map((f) => c.citizens.find((x) => x.id === (f.a === z.id ? f.b : f.a))?.home),
      ...c.memories.filter((m) => m.of === z.id && m.place).slice(-2).map((m) => m.place),
      ...cafes.map((b) => b.id).sort(() => roll() - 0.5).slice(0, 1),
      ...wells.map((w) => w.id).sort(() => roll() - 0.5).slice(0, 2),
      c.buildings.filter((b) => b.kind !== "home" && b.id !== work)[Math.floor(roll() * 9)]?.id,
    ].filter((x): x is string => Boolean(x && net.door.has(x)));
    const round: string[] = [home, work];
    for (const o of new Set(others)) if (o !== home && o !== work) round.push(o, ...(roll() > 0.5 ? [work] : []));
    const legs: Leg[] = [];
    let total = 0;
    let last = round[round.length - 1];
    for (const to of round.length > 1 ? round : []) {
      if (to === last) continue;
      const line = go(last, to, n);
      if (!line) continue;
      const walk = lengthOf(line) / PACE;
      const stay = to === work ? 90 + roll() * 110 : to === home ? 80 + roll() * 90 : cafes.some((b) => b.id === to) ? 50 + roll() * 50 : 24 + roll() * 30;
      legs.push({ to, line, walk, stay, begins: total });
      total += walk + stay;
      last = to;
    }
    if (legs.length) days.set(z.id, { legs, total, off: roll() * total, work: legs.findIndex((l) => l.to === work), n });
  });
  // who has been called to work, since when, and from where
  const called = new Map<string, { since: number; leg: Leg; done?: number }>();
  const inLeg = (l: Leg, u: number, base: number, n: number): Where => {
    const walking = u < l.walk;
    const { p, a, rest } = along(l.line, Math.min(u, l.walk) * PACE);
    const at = walking ? null : chair(by.get(l.to)!, n);
    if (at) return { p: at.p, a: at.a, walking, gone: base, place: l.to, ahead: [], indoors: false, sit: true, left: 0 };
    return { p, a, walking, gone: base + Math.min(u, l.walk) * PACE, place: l.to, ahead: walking ? rest : [], indoors: !walking && !spotIn(by.get(l.to)!), left: Math.max(0, l.walk - u) };
  };
  const usual = (id: string, t: number): Where | null => {
    const d = days.get(id);
    if (!d) return null;
    const u = (((t + d.off) % d.total) + d.total) % d.total;
    let i = d.legs.length - 1;
    while (i > 0 && d.legs[i].begins > u) i--;
    return inLeg(d.legs[i], u - d.legs[i].begins, 0, d.n);
  };
  return {
    ids: [...still.keys(), ...days.keys()],
    at(id, t, busy = false) {
      const stays = still.get(id);
      if (stays) return stays;
      const d = days.get(id);
      if (!d) return null;
      let k = called.get(id);
      if (busy && !k && d.work >= 0) {
        const now = usual(id, t)!;
        const to = d.legs[d.work].to;
        let line: Pt[];
        if (now.place === to) line = now.ahead.length ? now.ahead : [now.p];
        else {
          // on from where it is: ahead to the next knot of its way, and from there to work
          const isKnot = (p: Pt) => net.at.some((q) => dist(p, q) < 0.05);
          // on its last steps to somewhere there is no knot ahead: it gets there, and sets out from there
          const from = now.ahead.some(isKnot) ? now.ahead : [...now.ahead, ...(go(now.place, to, d.n) ?? [now.p])];
          const knot = from.findIndex(isKnot);
          const n = knot < 0 ? -1 : net.at.findIndex((q) => dist(from[knot], q) < 0.05);
          const rest = n < 0 ? null : route(net, n, net.door.get(to)!);
          const end = stand(by.get(to)!, d.n);
          line = rest ? [...from.slice(0, knot), ...rest, ...(end ? [end] : inside(by.get(to)!))] : [now.p];
        }
        called.set(id, (k = { since: t, leg: { to, line, walk: lengthOf(line) / PACE, stay: 0, begins: 0 } }));
      }
      if (!k) return usual(id, t);
      const w = inLeg(k.leg, t - k.since, 0, d.n);
      if (busy || w.walking) return w;
      // its work is done: the day goes on from there
      called.delete(id);
      d.off = d.legs[d.work].begins + d.legs[d.work].walk - t;
      return usual(id, t);
    },
  };
  /** two steps through a door, for a place one can't be seen in */
  function inside(b: CityBuilding): Pt[] {
    const o = doorOf(b);
    const [x, y] = turned(0, -1.6, b.angle);
    return [[o[0] + x, o[1] + y]];
  }
}

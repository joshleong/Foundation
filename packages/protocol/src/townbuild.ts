/**
 * Where things can stand in a town, and a whole town laid out from its work and a number. `plotsOn` knows the ground
 * its streets, lands and buildings take, so the town that is founded and the town that goes on growing (towngrowth.ts)
 * put a door to a path by the same rules. Pure.
 */
import { convexOverlap, distToLine, inPolygon, turned, type City, type CityBuilding, type CityWho, type CityBuildingKind, type CityLandKind, type CityStreetKind, type Pt } from "./cities.ts";
import { arc, TOWN_LAYS } from "./townplans.ts";
import { doorstep, formFoot, formParts, nearestOnLine, townDice, townForm, CITY_WORKS, TOWN_FORMS, TOWN_H, TOWN_W, TOWN_WORKS, type CityWork, type TownForm, type TownFormKind } from "./towns.ts";
import { footways, halfOf, lineLength, meets, pointAlong, promenades, ROAD, spursOf } from "./townways.ts";

const PI = Math.PI;
const CAFES = ["The Kettle", "Corner Cup", "Slow Pour", "Two Spoons", "The Warm Window", "Crumb", "Late Bread", "The Blue Chair", "Second Cup", "Sunday Table"];
const WELLS = ["Elder’s Well", "Rain Well", "Shade Well", "Sitting Well", "Low Well", "Bird Well", "Far Well"];
const HOMES: Record<string, string[]> = {
  ring: ["East Ring", "Moon Ring", "Rain Ring", "Quiet Ring", "Old Ring"],
  quad: ["Square House", "Granary Court", "Stone Court"],
  emerge: ["Under the Hill", "Hollow House", "Grass House"],
  sweep: ["Slope House", "Ski House", "Leeward", "Windward", "Low Eaves"],
  planks: ["Slope Cabin", "Pine Point", "Plank House", "Long Rafter", "Cedar Eye"],
  split: ["Three Gables", "Open Wall", "Slit House"],
  tower: ["High Homes", "Upper Windows", "Cloud House"],
  terrace: ["Step House", "Fern Terrace", "Morning Terrace"],
  cottage: ["Finch", "Wren", "Plover", "Thrush", "Lark", "Swift", "Heron", "Dunlin"],
};
/** the next name for a home of a form, for a café, for a well: none is given twice */
export function townName(kind: TownFormKind, taken: ReadonlySet<string>): string {
  const l = kind === "cafe" ? CAFES : kind === "well" ? WELLS : (HOMES[kind] ?? ["House"]);
  for (let n = 0; ; n++) {
    const name = n < l.length ? l[n] : `${l[n % l.length]} ${Math.floor(n / l.length) + 1}`;
    if (!taken.has(name)) return name;
  }
}

export type Placing = Pick<CityBuilding, "kind" | "name" | "pos" | "angle"> & { form: TownForm };
export interface TownPlan {
  streets: Array<{ kind: CityStreetKind; name: string; line: Pt[] }>;
  lands: Array<{ kind: CityLandKind; name: string; shape: Pt[] }>;
  buildings: Placing[];
}
const r1 = (n: number) => Math.round(n * 10) / 10;
/** a town is laid across its ground at this turn, so its fronts are seen from a corner */
const LAID = -32;
const PAD = 9;
/** its railway runs along the south of it, in front of everything, where a train is seen from end to end: metres in from that edge */
const TRACK_IN = 17;

export interface Plots {
  within: (p: Pt, pad?: number) => boolean;
  fits: (pos: Pt, angle: number, f: TownForm, gap: number) => boolean;
  /** it stands there now, and its doorstep is kept clear */
  put: (b: Placing) => void;
  sized: (kind: TownFormKind, scale?: number, loose?: number) => TownForm;
  /** the best front on a street for a form, by `likes`; null when nowhere is left */
  front: (form: TownForm, likes: (pos: Pt) => number, gap: number) => { pos: Pt; angle: number } | null;
  /** a tree well on open ground near a path, standing there now; null when there is no room for one */
  well: (scale: number, name: string) => Placing | null;
}
export function plotsOn({ streets, lands, deep }: { streets: TownPlan["streets"]; lands: ReadonlyArray<{ shape: Pt[] }>; deep: number }, roll: () => number): Plots {
  const feet: Array<{ at: Pt; foot: Pt[] }> = [];
  const steps: Pt[][] = [];
  const within = ([x, y]: Pt, pad = PAD) => x > pad && y > pad && x < TOWN_W - pad && y < deep - pad;
  // the ground its streets take: a road in with room at its stop, the walk it becomes, a path, the railway
  let taken: { of: number; ways: Array<{ line: Pt[]; half: number }>; walks: Pt[][]; fronts: Array<{ p: Pt; a: number; half: number }> } = { of: -1, ways: [], walks: [], fronts: [] };
  const streetsNow = () => {
    if (taken.of === streets.length) return taken;
    const walked = promenades(streets, deep);
    const fronts: typeof taken.fronts = [];
    for (const { line: l, half } of [...streets.flatMap((s) => (s.kind === "path" ? [{ line: s.line, half: halfOf("path") }] : [])), ...walked.map(({ line }) => ({ line, half: ROAD.walk / 2 }))])
      for (let i = 1; i < l.length; i++) {
        const [a, b] = [l[i - 1], l[i]];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let s = 1; s < len; s += 3) fronts.push({ p: [a[0] + ((b[0] - a[0]) * s) / len, a[1] + ((b[1] - a[1]) * s) / len], a: Math.atan2(b[1] - a[1], b[0] - a[0]), half });
      }
    return (taken = {
      of: streets.length,
      ways: [
        ...streets.flatMap((s) => (s.kind === "road" ? [] : [{ line: s.line, half: halfOf(s.kind) + (s.kind === "path" ? 0.7 : 0.4) }])),
        ...walked.map(({ line }) => ({ line, half: halfOf("road") + 0.05 })),
        ...spursOf(streets, deep).map(({ line }) => ({ line, half: ROAD.beside + 0.9 })),
      ],
      walks: footways(streets, deep),
      fronts,
    });
  };
  const hits = (at: Pt, foot: Pt[], reach: number) => feet.some((o) => Math.hypot(o.at[0] - at[0], o.at[1] - at[1]) < reach + 40 && convexOverlap(foot, o.foot));
  const fits: Plots["fits"] = (pos, angle, f, gap) => {
    const foot = formFoot(f, pos, angle);
    if (!foot.every((p) => within(p))) return false;
    // nor in a lake, nor on the wooded rises about it
    if (lands.some((l) => foot.some((p, i) => [0, 0.33, 0.67].some((f) => inPolygon([p[0] + (foot[(i + 1) % foot.length][0] - p[0]) * f, p[1] + (foot[(i + 1) % foot.length][1] - p[1]) * f], l.shape))))) return false;
    // tall things keep clear of the far edge, where they would stand out over the card
    if (pos[1] < f.h * 1.1) return false;
    if (hits(pos, formFoot(f, pos, angle, gap), Math.hypot(f.w, f.d) / 2)) return false;
    const cut = (l: readonly Pt[], by: number) => {
      const clear = formFoot(f, pos, angle, by);
      return l.some((p, i) => i > 0 && crosses(clear, l[i - 1], p));
    };
    return !streetsNow().ways.some((s) => cut(s.line, s.half)) && !steps.some((l) => cut(l, 1.9));
  };
  // the way to its door goes round what stands there, not through
  const barred = (b: Placing) => {
    const step = doorstep(b, streetsNow().walks);
    return Boolean(step) && feet.some((o) => crosses(o.foot, step![0], step![1]));
  };
  const put: Plots["put"] = (b) => {
    feet.push({ at: b.pos, foot: formFoot(b.form, b.pos, b.angle) });
    const step = doorstep(b, streetsNow().walks);
    if (step) steps.push(step);
  };
  return {
    within,
    fits,
    put,
    sized(kind, scale = 1, loose = 0.1) {
      const s = TOWN_FORMS[kind].size;
      const k = () => scale * (1 - loose + 2 * loose * roll());
      return townForm(kind, Math.floor(roll() * 1e6), { w: s[0] * k(), d: s[1] * k(), h: s[2] * Math.sqrt(scale) * (1 - loose / 2 + loose * roll()) });
    },
    front(form, likes, gap) {
      let best: { pos: Pt; angle: number; score: number } | null = null;
      for (const f of streetsNow().fronts)
        for (const side of [1, -1]) {
          const back = f.half + 1.6 + form.d / 2 + (side > 0 ? 0 : 0.4);
          const n: Pt = [-Math.sin(f.a) * side, Math.cos(f.a) * side];
          const pos: Pt = [r1(f.p[0] + n[0] * back), r1(f.p[1] + n[1] * back)];
          // fronts that look towards the viewer show their doors and their glass
          const angle = Math.round((Math.atan2(-n[1], -n[0]) * 180) / PI - 90);
          const score: number = roll() * 0.55 - n[1] * 0.5 + likes(pos);
          if (best && score <= best.score) continue;
          if (fits(pos, angle, form, gap) && !barred({ kind: "home", name: "", pos, angle, form })) best = { pos, angle, score };
        }
      return best;
    },
    well(scale, name) {
      const form = this.sized("well", scale);
      const { walks } = streetsNow();
      for (let t = 0; t < 260; t++) {
        const pos: Pt = [r1(PAD + roll() * (TOWN_W - 2 * PAD)), r1(PAD + roll() * (deep - TRACK_IN - 8 - 2 * PAD))];
        const near = Math.min(...walks.map((l) => distToLine(pos, l)));
        if (near > form.w / 2 + 16 || !fits(pos, 0, form, 2.4)) continue;
        const q = walks.map((l) => nearestOnLine(pos, l)).sort((a, b) => a.d - b.d)[0].p;
        const angle = Math.round((Math.atan2(q[1] - pos[1], q[0] - pos[0]) * 180) / PI - 90);
        const b: Placing = { kind: "monument", name, pos, angle, form };
        if (barred(b)) continue;
        put(b);
        return b;
      }
      return null;
    },
  };
}

/** a whole town for one kind of work, the same for the same seed */
export function generateTown(work: CityWork, seed: number): TownPlan {
  const roll = townDice(seed + CITY_WORKS.indexOf(work) * 7919 + 1);
  const rule = TOWN_WORKS[work];
  const deep = rule.deep ?? TOWN_H;
  const trackY = deep - TRACK_IN;
  const mid: Pt = [TOWN_W / 2, deep / 2 - 6];
  const flip = roll() > 0.5 ? -1 : 1;
  const place = (p: Pt): Pt => {
    const [x, y] = turned(p[0], p[1] * flip, LAID);
    return [r1(mid[0] + x), r1(mid[1] + y)];
  };
  const laid = TOWN_LAYS[rule.lays[Math.floor(roll() * rule.lays.length)]](roll);
  const streets: TownPlan["streets"] = [];
  // the railway first: what is only for feet stops short of it, and a road goes over
  const sway = () => (roll() - 0.5) * 7;
  streets.push({ kind: "track", name: "Railway", line: ([0, 60, 120, 180, 240].map((x) => [x, r1(trackY + (x === 0 || x === 240 ? 0 : sway() * 0.6))]) as Pt[]).flatMap((p, i, l) => (i ? ease2(l[i - 1], p) : [p])) });
  for (const { name, kind, line } of laid.lines) {
    const pts = line.map(place);
    const dense: Pt[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
      for (let k = 1; k <= n; k++) dense.push([r1(a[0] + ((b[0] - a[0]) * k) / n), r1(a[1] + ((b[1] - a[1]) * k) / n)]);
    }
    // a line ends where the ground does; a road runs on over the railway where it meets it squarely enough
    const ok = ([x, y]: Pt) => x > 3 && y > 3 && x < TOWN_W - 3 && y < deep - 3 && (kind === "road" || y < trackY - 9);
    const first = dense.findIndex(ok);
    if (first < 0) continue;
    let last = first;
    while (last < dense.length - 1 && ok(dense[last + 1])) last++;
    const kept = dense.slice(first, last + 1);
    if (lineLength(kept) > 9) streets.push({ kind, name, line: thin(kept) });
  }
  const wild: TownPlan["lands"] = (laid.lands ?? []).map((l) => ({ ...l, shape: l.shape.map(place).map(([x, y]): Pt => [Math.max(1, Math.min(TOWN_W - 1, x)), Math.max(1, Math.min(trackY - 7, y))]) }));
  const site = plotsOn({ streets, lands: wild, deep }, roll);
  const { fits, sized } = site;
  const out: Placing[] = [];
  const put = (b: Placing) => {
    out.push(b);
    site.put(b);
  };

  // the station, its back to the railway and clear of any road over it, and a walk down to it from the nearest there is
  const track = streets[0].line;
  const over = spursOf(streets, deep).flatMap((r) => meets(r.line, track).map((x) => x.p));
  let stop: { pos: Pt; angle: number; walk: Pt[] | null; score: number } | null = null;
  // a smaller one where there is no room for the whole of it
  const halls = rule.halt ? [townForm("station", Math.floor(roll() * 1e6), { w: 30, d: 11, h: 6 })] : [sized("station", 1, 0.06), townForm("station", 2, { w: 36 }), townForm("station", 3, { w: 30, d: 11 })];
  let hall = halls[0];
  for (const h of halls) if (!stop) for (let s = 24; s < lineLength(track) - 24; s += 3) {
    hall = h;
    const { p, dir } = pointAlong(track, s);
    const north: Pt = [dir[1], -dir[0]];
    const back = halfOf("track") + 0.5 + hall.d / 2;
    const pos: Pt = [r1(p[0] + north[0] * back), r1(p[1] + north[1] * back)];
    const angle = Math.round((Math.atan2(dir[1], dir[0]) * 180) / PI) + 180;
    if (!fits(pos, angle, hall, 1)) continue;
    const door: Pt = [pos[0] + north[0] * (hall.d / 2 + 9), pos[1] + north[1] * (hall.d / 2 + 9)];
    const near = footways(streets, deep).map((l) => nearestOnLine(door, l)).sort((a, b) => a.d - b.d)[0];
    const walk = near && near.d > 4 && near.d < 90 && !crosses(formFoot(hall, pos, angle, halfOf("path") + 0.3), near.p, door) ? [near.p, door] : null;
    const held = over.some((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) < 36) ? 90 : 0;
    const score = held + (walk ? near.d * 0.5 : near && near.d <= 4 ? 0 : 60) + Math.abs(pos[0] - mid[0]) * 0.12;
    if (!stop || score < stop.score) stop = { pos, angle, walk, score };
  }
  if (stop) {
    if (stop.walk) streets.push({ kind: "path", name: "Station walk", line: stop.walk.map((p): Pt => [r1(p[0]), r1(p[1])]) });
    put({ kind: "station", name: rule.halt ? "The Halt" : "The Station", pos: stop.pos, angle: stop.angle, form: hall });
  }

  // the heart: in the middle, or as near to it as its streets leave room, its front to the viewer
  const heart = sized(rule.heart.form, rule.heart.scale, 0.02);
  let at: { pos: Pt; angle: number } | null = null;
  for (let r = 0; r < 96 && !at; r += 3)
    for (let i = 0; i < Math.max(1, r); i++) {
      const a = (i / Math.max(1, r)) * 2 * PI + 1;
      const pos: Pt = [r1(mid[0] + Math.cos(a) * r), r1(mid[1] + Math.sin(a) * r)];
      if (fits(pos, LAID, heart, 2)) {
        at = { pos, angle: LAID };
        break;
      }
    }
  if (at) put({ kind: rule.heart.kind, name: rule.heart.names[0], ...at, form: heart });

  const to = (q: Pt) => (p: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const quarters = laid.quarters.map((q) => ({ ...q, at: place(q.at) }));
  const inside = (p: Pt) => quarters.some((q) => to(q.at)(p) < q.r);
  const along = (p: { form: TownFormKind; kind: CityBuildingKind; name: string; scale?: number }, likes: (pos: Pt) => number, gap: number) => {
    const form = sized(p.form, p.scale);
    const best = site.front(form, likes, gap);
    if (best) put({ kind: p.kind, name: p.name, pos: best.pos, angle: best.angle, form });
  };
  // a town is built from its middle out; what a deeper ground has beyond that is there to grow into
  const far = (p: Pt) => Math.hypot((p[0] - mid[0]) / (TOWN_W / 2), (p[1] - mid[1]) / (TOWN_H / 2));
  // somewhere to sit with a coffee: one by the heart, one where people come in
  const arrive = spursOf(streets, deep).map((x) => x.line[x.line.length - 1]).sort((a, b) => far(a) - far(b))[0] ?? stop?.pos ?? mid;
  const cafes = CAFES.slice(0, 6).sort(() => roll() - 0.5);
  for (const [i, near] of [at?.pos ?? mid, arrive, ...quarters.map((q) => q.at)].slice(0, rule.cafes ?? 2).entries()) along({ form: "cafe", kind: "cafe", name: cafes[i] }, (pos) => -to(near)(pos) / 24, 2.4);
  const works = rule.work.flatMap((p) => p.names.map((name) => ({ ...p, name })));
  works.sort((a, b) => TOWN_FORMS[b.form].size[0] * TOWN_FORMS[b.form].size[1] * (b.scale ?? 1) ** 2 - TOWN_FORMS[a.form].size[0] * TOWN_FORMS[a.form].size[1] * (a.scale ?? 1) ** 2);
  for (const p of works) along(p, (pos) => -0.5 * far(pos) - (inside(pos) ? 0.8 : 0), 3.2);
  // homes gather in the quarters, a few of each kind in every one
  const named = new Set<string>();
  let turn = 0;
  for (const h of rule.homes)
    for (let i = 0; i < h.n; i++) {
      const q = quarters[turn++ % quarters.length];
      const name = townName(h.form, named);
      named.add(name);
      along({ form: h.form, kind: "home", name, scale: h.scale }, (pos) => -Math.max(0, to(q.at)(pos) - q.r * 0.7) / 26, h.form === "cottage" ? 2 : 3);
    }
  // tree wells take the open ground that is left, the widest places first
  for (let i = 0; i < rule.wells; i++) {
    const w = site.well(1.25 - (0.5 * i) / Math.max(1, rule.wells - 1), WELLS[i % 7]);
    if (w) out.push(w);
  }
  const lands: TownPlan["lands"] = wild.map((l) => ({ ...l }));
  const round = (c: Pt, r: number) => arc(r, 0, 2 * PI - 0.2).map((p): Pt => [r1(Math.max(1, Math.min(TOWN_W - 1, c[0] + p[0]))), r1(Math.max(1, Math.min(deep - 1, c[1] + p[1])))]);
  if (rule.land) lands.push({ kind: rule.land.kind, name: rule.land.name, shape: round(rule.land.at ? place(rule.land.at) : (at?.pos ?? mid), rule.land.r) });
  // a neighbourhood is where its houses came to stand
  const theirs = quarters.map(() => [] as Pt[]);
  for (const b of out) if (b.kind === "home") {
    const [n, q] = quarters.map((x, i) => [i, x] as const).sort((x, y) => to(x[1].at)(b.pos) - to(y[1].at)(b.pos))[0];
    if (to(q.at)(b.pos) < q.r + 16) theirs[n].push(b.pos);
  }
  quarters.forEach((q, i) => {
    const l = theirs[i];
    if (l.length < 2) return;
    const c: Pt = [l.reduce((s, p) => s + p[0], 0) / l.length, l.reduce((s, p) => s + p[1], 0) / l.length];
    lands.push({ kind: "quarter", name: q.name, shape: round(c, Math.min(34, 10 + Math.max(...l.map(to(c))))) });
  });
  return { streets, lands, buildings: out };
}
/** from one point to the next as a line that leaves and comes in level: a railway's bend */
const ease2 = (a: Pt, b: Pt): Pt[] => Array.from({ length: 6 }, (_, i) => {
  const t = (i + 1) / 6;
  return [r1(a[0] + (b[0] - a[0]) * t), r1(a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t))];
});
/** a line without the points that say nothing: none left out is further than a hand from what is drawn */
function thin(l: Pt[]): Pt[] {
  if (l.length < 3) return l;
  let far = 0;
  let at = 0;
  for (let i = 1; i < l.length - 1; i++) {
    const { d } = nearestOnLine(l[i], [l[0], l[l.length - 1]]);
    if (d > far) [far, at] = [d, i];
  }
  return far < 0.12 ? [l[0], l[l.length - 1]] : [...thin(l.slice(0, at + 1)).slice(0, -1), ...thin(l.slice(at))];
}
function crosses(foot: readonly Pt[], a: Pt, b: Pt): boolean {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const n: Pt = [((b[1] - a[1]) / l) * 0.02, (-(b[0] - a[0]) / l) * 0.02];
  return convexOverlap(foot, [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]]);
}

/** that town standing, with nobody in it and on no grid: everything in it `by` whoever lays it out, a minute apart */
export function plannedTown(o: { id: string; work: CityWork; seed: number; by: CityWho; at: number; of?: "sessions" }): City {
  const plan = generateTown(o.work, o.seed);
  const deep = TOWN_WORKS[o.work].deep;
  let n = 0;
  const made = (pre: string) => ({ id: `${pre}${++n}`, by: o.by, at: o.at + n * 60_000 });
  return {
    id: o.id,
    head: { is: "city", by: o.by, at: o.at, work: o.work, ...(deep ? { deep } : {}), ...(o.of ? { of: o.of } : {}) },
    citizens: [],
    streets: plan.streets.map((p) => ({ is: "street", ...made("s"), ...p })),
    lands: plan.lands.map((l) => ({ is: "land", ...made("l"), ...l })),
    districts: [],
    buildings: plan.buildings.map((b) => ({ is: "building", ...made("b"), ...b, parts: formParts(b.form) })),
    memories: [],
    customs: [],
  };
}

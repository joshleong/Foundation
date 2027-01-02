/**
 * Full screen in a town: the same model as its picture on the grid, live. Drag moves over it, the wheel comes closer to
 * what is under the pointer, and a drag with the right button (or the two turn buttons) walks round it. While it moves
 * it is drawn in one light worked out for the whole of it; at rest the light goes on adding up until it is the still.
 *
 * Click a building and its roof comes off (rooms.ts): the rooms are there, and whoever is in.
 *
 * An office works on a project, and the computers in it are what is really running on that (computers.ts).
 *
 * Its citizens go about their day in it (walk.ts). The way someone is going shows faintly as the pointer comes near them,
 * and stays while they are picked, in the town or beside it.
 *
 * With `agent` it is a small view kept on that one (AgentPlaceView.tsx): the town alone, with nothing beside it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildingHeight, CITY_BUILDINGS, hobbyOf, isSessionTown, projectOf, isHigher, isStack, levelName, levelsOf, storeyWords, underWay, cityGround, partAt, quarterAt, TOWN_FORMS, type City, type CityBuilding, type CodeSession, type Pt } from "@foundation/protocol";
import { agoWords } from "../../components/SectionAgents";
import { CitySide, HoverName, list } from "../CitySide";
import type { WayOut } from "../cities";
import { useComputers } from "./useComputers";
import { isUp } from "./site";
import { onCityClock, stillMotion } from "../life";
import { readTownLook } from "./look";
import { paintLamps, paintLife, type Walker } from "./people";
import { cutOf, doesWords, floorIn, litOn, opens, openUp, seating, type Opened, type Seat } from "./rooms";
import type { Near } from "./shot";
import type { Eye, Figures, Sight, Studio } from "./studio";
import { everyone, placeTags, REACH, roomLight, townNow, TownTags, useBusy, useRolling, useTownModel, useWalkers } from "./TownPlate";
import { fitted, frameOf, gridEye } from "./view";
import { CodeSessionRead } from "../../shell/CodeSessionRead";
import { T3Beside } from "../../t3/T3Beside";
import { CodeRow } from "../../shell/CodeSessions";
import { goingInto } from "../sessions";
import { SessionSide } from "../SessionSide";

const NEAREST = 42;
/** passes added while it rests */
const REST = 28;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (t: number) => 1 - (1 - t) ** 3;

/** how long until then, as one says it */
const inWords = (at: number) => {
  const m = Math.max(1, Math.round((at - Date.now()) / 60_000));
  return m < 60 ? `in ${m} min` : `in ${Math.round(m / 60)} h`;
};
/** what brought a building on (protocol CityRaise) */
const why = (r: NonNullable<CityBuilding["raise"]>) => {
  const by = r.by.name;
  return `, since ${{ memory: `${by} finished something here`, citizen: `${by} came to live here`, way: `${by} laid a way here`, town: `${by} founded another town`, custom: "a custom took hold here", project: `${by} gave an office its project` }[r.after]}`;
};

/** the outline of points on the screen */
function hull(p: Pt[]): Pt[] {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (l: Pt[]) => {
    const out: Pt[] = [];
    for (const q of l) {
      while (out.length > 1 && (out[out.length - 1][0] - out[out.length - 2][0]) * (q[1] - out[out.length - 2][1]) - (out[out.length - 1][1] - out[out.length - 2][1]) * (q[0] - out[out.length - 2][0]) <= 0) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...half(s), ...half(s.reverse())];
}
const inHull = (p: Pt, h: Pt[]) => h.every((a, i) => {
  const b = h[(i + 1) % h.length];
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0;
});

interface Rest {
  near: Near;
  sight: Sight;
  figures: Figures;
}
/** how long a roof takes to come off, and to go back, seconds */
const OFF = 0.95;
const ON = 0.45;
/** how one looks into a room: steeply, so that its walls hide little of it */
const INTO = 57;

export function TownWithin({ city, name, ways, actions, Reader = CodeSessionRead, agent, onAgent }: { city: City; name: string; ways: readonly WayOut[]; actions?: React.ReactNode; Reader?: typeof CodeSessionRead; agent?: string; onAgent?: (id: string) => void }) {
  const alone = agent !== undefined;
  const ofSessions = isSessionTown(city);
  const host = useRef<HTMLDivElement>(null);
  const sky = useRef<HTMLCanvasElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const signs = useRef<HTMLDivElement>(null);
  const { model } = useTownModel(city, true);
  const walkers = useWalkers(city);
  const busy = useBusy(city);
  const rolling = useRolling(city);
  const computers = useComputers(city);
  const [mark, setMark] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  // a session read from a computer's screen: its agent is no citizen of this town
  const [screen, setScreen] = useState<CodeSession | null>(null);
  const [hover, setHover] = useState<{ b: CityBuilding; x: number; y: number } | null>(null);
  const [fail, setFail] = useState("");
  const [ready, setReady] = useState(false);
  const [until, setUntil] = useState<number | null>(null);
  // the hint goes once it has been taken
  const [looked, setLooked] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [, tell] = useState(0);
  const names = useMemo(() => new Map(city.buildings.map((b) => [b.id, b.name])), [city.buildings]);
  const citizens = useMemo(() => new Map(city.citizens.map((z) => [z.id, z])), [city.citizens]);
  const stops = useMemo(() => [...new Set([city.head.at, ...[...city.streets, ...city.buildings].map((x) => x.at)])].sort((a, b) => a - b), [city]);

  // what is drawn from, without a render between
  const { deep, work } = city.head;
  const frame = useMemo(() => frameOf({ head: { deep, work } as City["head"] }), [deep, work]);
  const eye = useRef<Eye>(gridEye(1, frame));
  const fit = useRef(1);
  const moved = useRef(0);
  const flight = useRef<{ from: Eye; to: Eye; at: number; ms: number } | null>(null);
  const studio = useRef<Studio | null>(null);
  const rest = useRef<Rest | null>(null);
  // where the pointer is on the stage: the ways of those near it show
  const by = useRef<Pt | null>(null);
  const running = useCallback((id: string) => computers.get(id)?.filter((c) => c.on).length ?? 0, [computers]);
  const now = useRef({ city, walkers, busy, rolling, picked, names, running, before: false });
  now.current = { city, walkers, busy, rolling, picked, names, running, before: until !== null };
  // the roof that is off, or on its way; and the one that is wanted off
  const roof = useRef<{ o: Opened; f: number } | null>(null);
  const wanted = useRef<{ id: string; level: number } | null>(null);
  const seated = useRef<{ o: Opened; city: City; at: Map<string, Seat> } | null>(null);
  /** where someone is in the building that is open; none when they are on another of its floors */
  const seatOf = useCallback((id: string, o: Opened): Seat | undefined => {
    const c = now.current.city;
    if (seated.current?.o !== o || seated.current.city !== c) seated.current = { o, city: c, at: seating(c, o) };
    return seated.current.at.get(id);
  }, []);
  /** everyone now; those in the building whose roof is off, in their places in it */
  const all = useCallback((): Walker[] => {
    const n = now.current;
    if (n.before) return [];
    const r = roof.current;
    return everyone(n.walkers, n.busy, townNow()).map((w) => {
      const q = r && r.f > 0.35 && !w.walking && w.place === r.o.id ? seatOf(w.id, r.o) : undefined;
      return q ? { ...w, p: [q.x, q.y], z: q.z, a: q.a, sit: q.sit, indoors: false } : w;
    });
  }, [seatOf]);

  const held = useCallback((e: Eye): Eye => ({ ...e, k: clamp(e.k, fit.current * 0.9, NEAREST), tilt: clamp(e.tilt, 18, 86), x: clamp(e.x, 0, cityGround({ head: now.current.city.head }).w), y: clamp(e.y, 0, cityGround({ head: now.current.city.head }).h) }), []);
  const look = useCallback(
    (e: Eye) => {
      eye.current = held(e);
      moved.current = performance.now();
    },
    [held],
  );
  const flyTo = useCallback(
    (to: Partial<Eye>, ms = 620) => {
      if (stillMotion()) return look({ ...eye.current, ...to });
      flight.current = { from: eye.current, to: held({ ...eye.current, ...to }), at: performance.now(), ms };
    },
    [held, look],
  );

  // the live view: made with the model, thrown away on the way out
  useEffect(() => {
    const el = host.current;
    if (!model || !el) return;
    let gone = false;
    let raf = 0;
    let off = () => {};
    const canvas = document.createElement("canvas");
    el.prepend(canvas);
    // on a page with other things on it, nothing is made until it is scrolled to, and nothing drawn once it is past
    let here = false;
    let come = () => {};
    const seen = new Promise<void>((r) => (come = r));
    const io = new IntersectionObserver((es) => {
      here = es[es.length - 1].isIntersecting;
      if (here) come();
    });
    io.observe(el);
    void seen
      .then(() => import("./studio"))
      .then(({ Studio }) => {
        if (gone) return;
        const s = new Studio(canvas);
        studio.current = s;
        let lamp: string | undefined;
        let figures: { key: string; of: Figures } | null = null;
        const light = () => {
          const l = roomLight(el);
          lamp = l === "night" ? getComputedStyle(el).getPropertyValue("--town-night-lamp") : undefined;
          figures = null;
          s.look(readTownLook(l), l === "night");
          rest.current = null;
          moved.current = performance.now();
        };
        light();
        s.stand(model);
        roof.current = null;
        const theme = new MutationObserver(light);
        theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
        const size = () => {
          const f = fitted(el.clientWidth, el.clientHeight, frame);
          if (!f) return;
          const first = fit.current === 1;
          const was = fit.current;
          fit.current = f;
          look(first ? gridEye(f, frame) : { ...eye.current, k: (eye.current.k * f) / was });
        };
        size();
        const ro = new ResizeObserver(size);
        ro.observe(el);
        let set = false;
        // one thing asked of the card at a time; a machine drawing without one gets fewer passes
        let free = true;
        let slow = false;
        const wait = () => {
          free = false;
          const t = performance.now();
          void s.drawn().then(() => {
            free = true;
            const took = performance.now() - t;
            slow = took > 400;
            // a card with room to spare draws the moving view in more of the light, so that coming to rest changes little
            if (!set) s.soft = took < 8 ? Math.min(4, s.soft + 1) : took > 14 ? Math.max(1, s.soft - 1) : s.soft;
          });
        };
        // a roof comes off, or goes back before the next one does
        let drew = 0;
        const roofs = (t: number) => {
          const dt = stillMotion() ? 9 : Math.min(0.06, (t - drew) / 1000);
          drew = t;
          const want = now.current.before ? null : wanted.current;
          let r = roof.current;
          // another floor of the one that is open takes its place at once
          const other = r && want && r.o.id === want.id && r.o.level !== want.level;
          if ((!r || other) && want) {
            const b = now.current.city.buildings.find((x) => x.id === want.id);
            const o = b && openUp(b, now.current.running(b.id), want.level);
            if (!o) return void (wanted.current = null);
            r = roof.current = { o, f: r?.f ?? 0 };
            if (other) {
              s.open(o, r.f);
              moved.current = t;
            }
          }
          if (!r) return;
          const to = r.o.id === want?.id ? 1 : 0;
          if (r.f === to && to) return;
          r.f = to ? Math.min(1, r.f + dt / OFF) : Math.max(0, r.f - dt / ON);
          if (!to && r.f === 0) {
            roof.current = null;
            s.open(null);
          } else s.open(r.o, r.f);
          moved.current = t;
        };
        const draw = () => {
          raf = requestAnimationFrame(draw);
          if (!here) return;
          const t = performance.now();
          const fl = flight.current;
          if (fl) {
            const f = ease(Math.min(1, (t - fl.at) / fl.ms));
            const mix = (a: number, b: number) => a + (b - a) * f;
            eye.current = { x: mix(fl.from.x, fl.to.x), y: mix(fl.from.y, fl.to.y), k: fl.from.k * (fl.to.k / fl.from.k) ** f, turn: mix(fl.from.turn, fl.to.turn), tilt: mix(fl.from.tilt, fl.to.tilt) };
            moved.current = t;
            if (f === 1) flight.current = null;
          }
          if (!free) return;
          roofs(t);
          const px = Math.min(devicePixelRatio, 2);
          const [w, h] = [Math.round(el.clientWidth * px), Math.round(el.clientHeight * px)];
          if (!w || !h) return;
          const at = { ...eye.current, k: eye.current.k * px };
          if (t - moved.current < 140) {
            rest.current = null;
            set = false;
            s.view(at, w, h);
            const folk = all();
            const cars = now.current.before ? [] : now.current.rolling(townNow());
            s.walkers(folk.filter((p) => !p.indoors).map((p) => ({ x: p.p[0], y: p.p[1], z: p.z, a: p.a, step: p.gone / 1.5, still: !p.walking, sit: p.sit })));
            s.rolling(cars);
            s.pass(true);
            s.show();
            wait();
            people(s.sight());
            setReady(true);
            return;
          }
          if (!set) {
            // at rest: who is behind what, the figures for this side of them, and then the light
            set = true;
            const key = [at.turn, at.tilt, at.k].map((n) => n.toFixed(2)).join();
            if (figures?.key !== key) figures = { key, of: s.figures(at, clamp(at.k, 12, 40), clamp(at.k, 10, 26)) };
            s.walkers([]);
            s.rolling([]);
            s.view(at, w, h);
            s.pass(true);
            const nw = Math.min(900, w);
            const nh = Math.round((nw * h) / w);
            rest.current = { near: { w: nw, h: nh, d: s.near(nw, nh) }, sight: s.sight(), figures: figures.of };
            wait();
            return;
          }
          if (s.passes < (slow ? 5 : REST)) {
            s.pass();
            // it goes on from the picture it was moved in, and settles
            s.show();
            wait();
          }
        };
        const people = (sight: Sight) => {
          const n = now.current;
          const c = sky.current;
          if (!c) return;
          const r = rest.current;
          const [w, h] = [el.clientWidth, el.clientHeight];
          const folk = all();
          const cars = n.before ? [] : n.rolling(townNow());
          const ctx = c.getContext("2d")!;
          const px = Math.min(devicePixelRatio, 2);
          const [cw, ch] = [Math.round(w * px), Math.round(h * px)];
          if (c.width !== cw || c.height !== ch) {
            c.width = cw;
            c.height = ch;
          }
          ctx.clearRect(0, 0, cw, ch);
          const on = { w: cw, h: ch, k: eye.current.k * px, sight, lamp };
          if (r) paintLife(ctx, { ...on, ...r, picked: n.picked, by: by.current && { x: by.current[0] * px, y: by.current[1] * px }, ink: getComputedStyle(c).color }, folk, cars);
          else paintLamps(ctx, on, cars);
          placeTags(tags.current, folk, (p) => {
            const q = sight(p.p[0], p.p[1], (p.z ?? 0) + (p.sit ? 1.7 : 2.1));
            return q.x > 0 && q.x < 1 && q.y > 0 && q.y < 1 ? { x: q.x * w, y: q.y * h } : null;
          }, n.names);
          signs.current?.querySelectorAll<HTMLElement>("[data-sign]").forEach((tag) => {
            const b = n.city.buildings.find((x) => x.id === tag.dataset.sign);
            const open = roof.current?.o.id === b?.id;
            const q = b && !open ? sight(b.pos[0], b.pos[1], (b.form?.h ?? 6) + 1.5) : null;
            tag.style.visibility = q ? "visible" : "hidden";
            if (q) tag.style.transform = `translate(${(q.x * w).toFixed(1)}px, ${(q.y * h).toFixed(1)}px)`;
          });
        };
        const tick = () => here && rest.current && people(rest.current.sight);
        if (stillMotion()) {
          const t = window.setInterval(tick, 1000);
          off = () => clearInterval(t);
        } else off = onCityClock(tick);
        raf = requestAnimationFrame(draw);
        void s.warmLid();
        const stopLight = off;
        off = () => {
          stopLight();
          theme.disconnect();
          ro.disconnect();
        };
      })
      .catch((e: Error) => gone || setFail(e.message));
    return () => {
      gone = true;
      io.disconnect();
      cancelAnimationFrame(raf);
      off();
      studio.current?.dispose();
      studio.current = null;
      rest.current = null;
      canvas.remove();
    };
  }, [model, look, all, frame]);

  // come from its name on the grid: straight to that building
  useEffect(() => {
    const to = ready && !alone && goingInto(city.id);
    const at = to && city.buildings.find((x) => x.id === to.building);
    if (to && to.agent) follow(to.agent);
    else if (at) goTo(at);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const desk = agent && citizens.get(agent)?.desk;
  useEffect(() => {
    if (ready && agent) follow(agent);
  }, [ready, agent, desk && desk.floor, agent && citizens.get(agent)?.stays]); // eslint-disable-line react-hooks/exhaustive-deps

  // who is where, in words, once a second
  useEffect(() => {
    const t = setInterval(() => tell((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  // the town as it stood
  const upto = until === null ? Infinity : stops[until];
  useEffect(() => {
    const s = studio.current;
    if (!s) return;
    s.until(upto);
    moved.current = performance.now();
  }, [upto, ready]);
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => {
      const n = (until ?? 0) + 1;
      if (n >= stops.length - 1) {
        setUntil(null);
        setPlaying(false);
      } else setUntil(n);
    }, 260);
    return () => clearTimeout(t);
  }, [playing, until, stops.length]);

  const at = (e: { clientX: number; clientY: number }): Pt => {
    const r = host.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  /** the ground under a point of the stage */
  const ground = (p: Pt): Pt => {
    const s = studio.current;
    const px = Math.min(devicePixelRatio, 2);
    const g = s?.under(p[0] * px, p[1] * px);
    return g ? [g.x, g.y] : [eye.current.x, eye.current.y];
  };
  const personAt = (p: Pt): string | null => {
    const s = studio.current;
    if (!s) return null;
    const px = Math.min(devicePixelRatio, 2);
    let best: { id: string; d: number } | null = null;
    for (const w of all()) {
      if (w.indoors) continue;
      const q = s.on(w.p[0], w.p[1], (w.z ?? 0) + 1);
      const d = Math.hypot(q.x / px - p[0], q.y / px - p[1]);
      if (d < REACH && (!best || d < best.d)) best = { id: w.id, d };
    }
    return best?.id ?? null;
  };
  const buildingAt = (p: Pt): CityBuilding | null => {
    const s = studio.current;
    if (!s) return null;
    const px = Math.min(devicePixelRatio, 2);
    let best: { b: CityBuilding; d: number } | null = null;
    for (const b of city.buildings) {
      if (b.at > upto) continue;
      const foot = partAt(b, b.parts[0]).foot;
      const h = b.form?.h ?? buildingHeight(b);
      const out = hull(foot.flatMap(([x, y]): Pt[] => [0, h * 0.8].map((z): Pt => {
        const q = s.on(x, y, z);
        return [q.x / px, q.y / px];
      })));
      const d = s.on(b.pos[0], b.pos[1], h / 2).d;
      if (inHull(p, out) && (!best || d < best.d)) best = { b, d };
    }
    return best?.b ?? null;
  };

  useEffect(() => {
    const el = host.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      flight.current = null;
      setHover(null);
      const v = eye.current;
      const g = ground(at(e));
      const k = clamp(v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), fit.current * 0.9, NEAREST);
      const f = v.k / k;
      look({ ...v, k, x: g[0] + (v.x - g[0]) * f, y: g[1] + (v.y - g[1]) * f });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [look]); // eslint-disable-line react-hooks/exhaustive-deps

  const drag = useRef<{ x: number; y: number; eye: Eye; turn: boolean; moved: boolean } | null>(null);
  const [level, setLevel] = useState(0);
  /** the eye over a floor of a building: what lies high up is seen further from the viewer than it stands */
  const over = (b: CityBuilding, n: number) => {
    const back = (cutOf(b, n) - 2.5) / Math.tan((INTO * Math.PI) / 180);
    const a = (eye.current.turn * Math.PI) / 180;
    return { x: b.pos[0] - Math.sin(a) * back, y: b.pos[1] - Math.cos(a) * back };
  };
  const toLevel = (b: CityBuilding, n: number) => {
    setLevel(n);
    wanted.current = { id: b.id, level: n };
    flyTo(over(b, n), 420);
  };
  /** the floor to begin on: where someone is, else where something runs, else the ground */
  const firstLevel = (b: CityBuilding) => {
    const l = everyone(walkers, busy, townNow()).filter((w) => !w.walking && w.place === b.id).map((w) => floorIn(citizens.get(w.id)!, b));
    if (l.length) return Math.min(...l);
    return running(b.id) ? Array.from({ length: levelsOf(b.form!) }, (_, n) => n).find((n) => litOn(b, n, running(b.id))) ?? 0 : 0;
  };
  /** go to a building and take its roof off; with none, put the roof back */
  const goTo = (b: CityBuilding | null, floor?: number) => {
    setMark(b?.id ?? null);
    const into = Boolean(b && opens(b) && isUp(b, Date.now()) && underWay(b, Date.now()) === null);
    if (into) setLooked(true);
    const on = into ? (floor ?? firstLevel(b!)) : 0;
    setLevel(on);
    wanted.current = into ? { id: b!.id, level: on } : null;
    const el = host.current!;
    if (into) flyTo({ ...over(b!, on), k: clamp((0.56 * Math.min(el.clientWidth, el.clientHeight)) / Math.max(b!.form!.w, b!.form!.d, 12), fit.current * 2, 34), tilt: INTO }, 950);
    else if (b) flyTo({ x: b.pos[0], y: b.pos[1], k: Math.max(eye.current.k, fit.current * 2.4) });
    else if (eye.current.tilt === INTO) flyTo({ tilt: gridEye(1, frame).tilt, k: Math.min(eye.current.k, fit.current * 2.6) }, 700);
  };
  const follow = (id: string | null) => {
    setPicked(id);
    // someone at their desk is found by taking the roof off
    const z = id ? citizens.get(id) : undefined;
    const b = z?.stays === "in" && city.buildings.find((x) => x.id === z.work);
    if (b) return goTo(b, z.desk?.floor);
    const w = id ? walkers.at(id, townNow(), busy.has(id)) : null;
    if (w) flyTo({ x: w.p[0], y: w.p[1], k: Math.max(eye.current.k, fit.current * 1.7) });
  };
  const turnBy = (deg: number) => flyTo({ turn: Math.round((eye.current.turn + deg) / 45) * 45 }, 780);
  const whereabouts = (id: string) => {
    const w = walkers.at(id, townNow(), busy.has(id));
    if (!w) return "";
    const place = names.get(w.place) ?? "";
    return w.walking ? `Walking to ${place}` : busy.has(id) ? `At work in ${place}` : `At ${place}`;
  };

  const shown = city.buildings.find((b) => b.id === mark);
  const step = until ?? stops.length - 1;
  const rising = shown && underWay(shown, Date.now());
  const lives = shown ? city.citizens.filter((c) => c.home === shown.id).map((c) => c.name) : [];
  const quarter = shown && quarterAt(city, shown.pos);
  const who = new Map(city.citizens.map((c) => [c.id, c.name]));
  const floors = shown?.form && opens(shown) && rising === null ? levelsOf(shown.form) : 1;
  const peopled = new Set(floors > 1 && shown && until === null ? everyone(walkers, busy, townNow()).filter((w) => !w.walking && w.place === shown.id).map((w) => floorIn(citizens.get(w.id)!, shown)) : []);
  // who is in, and at what: a run of its own is told apart from the town's day
  const within = shown && until === null && !ofSessions ? everyone(walkers, busy, townNow()).filter((w) => !w.walking && w.place === shown.id).map((w) => {
    const seat = roof.current?.o.id === shown.id ? seatOf(w.id, roof.current.o) : undefined;
    const up = floors > 1 && !seat ? floorIn(citizens.get(w.id)!, shown) : null;
    const on = shown.kind === "home" ? hobbyOf(city.citizens.find((z) => z.id === w.id)!) : projectOf(city, shown.id);
    const making = seat && ["bench", "easel", "desk", "machine"].includes(seat.is);
    const at = seat ? `${doesWords(seat.is)}${making && on ? `, on ${on}` : ""}` : up === null ? "in" : `on ${levelName(up).toLowerCase()}`;
    return { id: w.id, says: busy.has(w.id) ? `${who.get(w.id)} is at work on this grid now, ${at === "in" ? "in here" : at}.` : `${who.get(w.id)} is ${at}.` };
  }) : [];
  const made = shown && city.memories.filter((m) => m.place === shown.id || ((m.kind === "made" || m.kind === "work") && city.citizens.some((c) => c.id === m.of && (c.home === shown.id || c.work === shown.id)))).at(-1);
  const lately = made ? `${who.get(made.of) ?? "Someone who left"} remembers: ${made.text}` : "";
  const screens = (shown && !ofSessions && computers.get(shown.id)) || [];
  // in a town of sessions, those at the desks of the floor that is open
  const here = shown && ofSessions ? city.citizens.filter((z) => z.session && z.work === shown.id) : [];
  const reading = (picked && citizens.get(picked)?.session) || screen;
  const shut = () => {
    setPicked(null);
    setScreen(null);
  };
  const taller = Boolean(shown?.form && shown.raise?.was && isHigher(shown.raise.was, shown.form));
  const works = shown && !ofSessions ? city.citizens.filter((c) => c.work === shown.id).map((c) => c.name) : [];
  return (
    <div className={`city-within${alone ? " is-alone" : ""}`}>
      <div
        ref={host}
        className="city-stage town-stage"
        data-town-stage={ready ? "here" : "coming"}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button > 2 || (e.target as Element).closest("button, input, .city-mark, .town-tags span")) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          flight.current = null;
          drag.current = { x: e.clientX, y: e.clientY, eye: eye.current, turn: e.button === 2 || e.altKey, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) {
            by.current = at(e);
            const b = buildingAt(at(e));
            const [x, y] = at(e);
            return setHover((had) => (b ? { b, x, y } : had && null));
          }
          const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
          if (!d.moved && Math.hypot(dx, dy) < 4) return;
          d.moved = true;
          setHover(null);
          if (d.turn) return look({ ...d.eye, turn: d.eye.turn - dx * 0.35, tilt: d.eye.tilt + dy * 0.25 });
          const a = (d.eye.turn * Math.PI) / 180;
          const [u, v] = [-dx / d.eye.k, -dy / d.eye.k / Math.sin((d.eye.tilt * Math.PI) / 180)];
          look({ ...d.eye, x: d.eye.x + u * Math.cos(a) + v * Math.sin(a), y: d.eye.y - u * Math.sin(a) + v * Math.cos(a) });
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d || d.moved) return;
          const z = personAt(at(e));
          if (z) return z === picked ? undefined : alone ? onAgent?.(z) : setPicked(z);
          const b = buildingAt(at(e));
          if (b?.id !== mark || !b) goTo(b);
          if (!alone) setPicked(null);
        }}
        onPointerCancel={() => void (drag.current = null)}
        onPointerLeave={() => {
          by.current = null;
          setHover(null);
        }}
      >
        <canvas ref={sky} className="town-sky" aria-hidden />
        <TownTags city={city} ref={tags} picked={picked} open={shown ? { id: shown.id, level } : null} onPick={(id) => (alone ? onAgent?.(id) : setPicked(picked === id ? null : id))} />
        {hover && hover.b.id !== mark && (
          <HoverName {...hover} says={underWay(hover.b, Date.now()) !== null ? `Being built, done ${inWords(hover.b.raise!.until)}` : opens(hover.b) ? "Click to look inside" : ""} />
        )}
        <div ref={signs} className="town-tags">
          {ofSessions && until === null && city.buildings.filter((b) => b.project).map((b) => {
            const of = city.citizens.filter((z) => z.session && z.work === b.id);
            const on = of.filter((z) => z.session!.working).length;
            return (
              <span key={b.id} data-sign={b.id} className={`town-sign${on ? "" : " is-quiet"}`} onClick={() => goTo(b)}>
                <b>{b.name}</b>
                <small>{on ? `${on} at work` : of.length}</small>
              </span>
            );
          })}
          {!ofSessions && until === null && [...computers].map(([id, l]) => {
            const n = l.filter((c) => c.on).length;
            return n ? (
              <span key={id} data-sign={id} className="town-sign" onClick={() => goTo(city.buildings.find((b) => b.id === id) ?? null)}>
                <b>{projectOf(city, id)}</b>
                <small>{n} running</small>
              </span>
            ) : null;
          })}
        </div>
        {ready && !alone && !looked && !shown && <p className="town-hint">{ofSessions ? "Click a project to look inside, or someone to read their session" : "Click a house or an office to look inside"}</p>}
        {fail && <p className="city-open">This window can’t draw the town: {fail}</p>}
        <div className="city-bar town-turns" role="group" aria-label="Walk round it">
          {alone && (
            <button type="button" onClick={() => follow(agent)}>
              Back to it
            </button>
          )}
          <button type="button" onClick={() => turnBy(-45)}>
            Turn left
          </button>
          <button
            type="button"
            onClick={() => {
              goTo(null);
              flyTo({ ...gridEye(fit.current, frame) }, 780);
            }}
          >
            Whole town
          </button>
          <button type="button" onClick={() => turnBy(45)}>
            Turn right
          </button>
        </div>
        {shown && !alone && (
          <article className="city-mark" data-city-mark={shown.id}>
            <header>
              <b>{shown.name}</b>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => goTo(null)}>
                ✕
              </button>
            </header>
            <p className="city-dim">
              {CITY_BUILDINGS[shown.kind].label}
              {shown.form && `, ${isStack(shown.form.kind) ? storeyWords(shown.form) : TOWN_FORMS[shown.form.kind].about}`}{quarter && `, in ${quarter.name}`}.{!here.length && ` Raised by ${shown.by.name}, ${agoWords(shown.at)}.`}
              {here.length > 0 && ` ${here.length} session${here.length === 1 ? "" : "s"} in the last 30 days.`}
              {!here.length && projectOf(city, shown.id) && ` Works on ${projectOf(city, shown.id)}.`}
            </p>
            {floors > 1 && (
              <div className="town-lift" role="group" aria-label="Floors">
                {Array.from({ length: floors }, (_, n) => (
                  <button key={n} type="button" aria-label={levelName(n)} aria-pressed={level === n} data-in={peopled.has(n) || undefined} data-tip={peopled.has(n) ? `${levelName(n)}, someone is in` : levelName(n)} onClick={() => toLevel(shown, n)}>
                    {n ? n + 1 : "G"}
                  </button>
                ))}
              </div>
            )}
            {shown.raise && (rising !== null || shown.raise.was) && (
              <p data-raise={rising === null ? "done" : "under-way"}>
                {rising === null ? `${taller ? "Built higher" : "Built again"}${why(shown.raise)}.` : `${taller ? "Being built higher" : shown.raise.was ? "Being built again" : "Being built"}, done ${inWords(shown.raise.until)}${why(shown.raise)}.`}
              </p>
            )}
            {shown.why && <p>{shown.why}</p>}
            {lives.length > 0 && <p className="city-dim">Home to {list(lives)}.</p>}
            {works.length > 0 && <p className="city-dim">{list(works)} work{works.length === 1 ? "s" : ""} here.</p>}
            {here.length > 0 && (
              <ul className="ss-list is-flat" aria-label={levelName(level)}>
                {here.filter((z) => z.desk?.floor === level).map((z) => (
                  <CodeRow key={z.id} s={z.session!} onOpen={() => setPicked(z.id)} />
                ))}
              </ul>
            )}
            {within.map((w) => (
              <p key={w.id} data-within={w.id}>
                {w.says}
              </p>
            ))}
            {screens.length > 0 && (
              <ul className="town-computers" aria-label="On its computers">
                {screens.slice(0, 8).map((c) => (
                  <li key={c.id} data-on={c.on || undefined}>
                    {c.session ? (
                      <button type="button" className="town-thread" onClick={() => setScreen(c.session!)}>
                        {c.name}
                      </button>
                    ) : (
                      <span className="town-thread">{c.name}</span>
                    )}
                    <small>{c.says}</small>
                  </li>
                ))}
                {screens.length > 8 && <li><small>and {screens.length - 8} more</small></li>}
              </ul>
            )}
            {within.length === 0 && !here.length && rising === null && opens(shown) && <p className="city-dim">Nobody is in just now.</p>}
            {lately && <p className="city-dim">{lately}</p>}
          </article>
        )}
        {stops.length > 2 && !alone && (
          <div className="city-time">
            <button
              type="button"
              className="icon-btn"
              aria-label={playing ? "Pause" : "Watch it being built"}
              data-tip={playing ? "Pause" : "Watch it being built"}
              onClick={() => {
                if (!playing && step >= stops.length - 1) setUntil(0);
                setPlaying(!playing);
              }}
            >
              {playing ? "❚❚" : "▶"}
            </button>
            <input type="range" min={0} max={stops.length - 1} value={step} aria-label="The town as it stood" onChange={(e) => { setPlaying(false); const n = Number(e.target.value); setUntil(n >= stops.length - 1 ? null : n); }} />
            <span>{until === null ? "Now" : `${step} of ${stops.length - 1}`}</span>
          </div>
        )}
      </div>
      {alone ? null : reading ? (
        <aside className="city-side is-reading" aria-label={`${name}, ${reading.title}`}>
          {reading.own ? <T3Beside s={reading} onClose={shut} /> : <Reader s={reading} onClose={shut} closeLabel="Back to the town" inTown />}
        </aside>
      ) : ofSessions ? (
        <SessionSide city={city} name={name} onPick={follow} />
      ) : (
        <CitySide city={city} name={name} ways={ways} actions={actions} onGo={goTo} picked={picked} onPick={follow} whereabouts={whereabouts} />
      )}
    </div>
  );
}

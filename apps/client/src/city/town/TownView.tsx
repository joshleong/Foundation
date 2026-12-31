/**
 * Full screen in a town: the same model as its picture on the grid, live. Drag moves over it, the wheel comes closer to
 * what is under the pointer, and a drag with the right button (or the two turn buttons) walks round it. While it moves
 * it is drawn in one light worked out for the whole of it; at rest the light goes on adding up until it is the still.
 *
 * Its citizens go about their day in it (walk.ts). Pick one, in the town or beside it, and the whole way they are going
 * is dotted out to its door.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildingHeight, CITY_BUILDINGS, partAt, TOWN_FORMS, TOWN_H, TOWN_W, type City, type CityBuilding, type Pt } from "@foundation/protocol";
import { agoWords } from "../../components/SectionAgents";
import { CitySide, HoverName, list } from "../CitySide";
import type { WayOut } from "../cities";
import { onCityClock, stillMotion } from "../life";
import { readTownLook } from "./look";
import { paintPeople, type Walker } from "./people";
import { holdShots, type Near } from "./shot";
import type { Eye, Sight, Sprites, Studio } from "./studio";
import { everyone, placeTags, roomLight, townNow, TownTags, useBusy, useTownModel, useWalkers } from "./TownPlate";
import { fitted, gridEye } from "./view";

const NEAREST = 42;
/** passes added while it rests */
const REST = 28;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (t: number) => 1 - (1 - t) ** 3;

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
  people: Sprites;
}

export function TownWithin({ city, name, ways, actions }: { city: City; name: string; ways: readonly WayOut[]; actions?: React.ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const sky = useRef<HTMLCanvasElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const model = useTownModel(city, true);
  const walkers = useWalkers(city);
  const busy = useBusy(city);
  const [mark, setMark] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [hover, setHover] = useState<{ b: CityBuilding; x: number; y: number } | null>(null);
  const [fail, setFail] = useState("");
  const [ready, setReady] = useState(false);
  const [until, setUntil] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [, tell] = useState(0);
  const names = useMemo(() => new Map(city.buildings.map((b) => [b.id, b.name])), [city.buildings]);
  const stops = useMemo(() => [...new Set([city.head.at, ...[...city.streets, ...city.buildings].map((x) => x.at)])].sort((a, b) => a - b), [city]);

  // what is drawn from, without a render between
  const eye = useRef<Eye>(gridEye(1));
  const fit = useRef(1);
  const moved = useRef(0);
  const flight = useRef<{ from: Eye; to: Eye; at: number; ms: number } | null>(null);
  const studio = useRef<Studio | null>(null);
  const rest = useRef<Rest | null>(null);
  const now = useRef({ walkers, busy, picked, names, before: false });
  now.current = { walkers, busy, picked, names, before: until !== null };

  const held = useCallback((e: Eye): Eye => ({ ...e, k: clamp(e.k, fit.current * 0.9, NEAREST), tilt: clamp(e.tilt, 18, 86), x: clamp(e.x, 0, TOWN_W), y: clamp(e.y, 0, TOWN_H) }), []);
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
    const goOn = holdShots();
    const canvas = document.createElement("canvas");
    el.prepend(canvas);
    void import("./studio")
      .then(({ Studio }) => {
        if (gone) return;
        const s = new Studio(canvas);
        studio.current = s;
        const light = () => {
          const l = roomLight(el);
          s.look(readTownLook(l), l === "night");
          rest.current = null;
          moved.current = performance.now();
        };
        light();
        s.stand(model);
        const theme = new MutationObserver(light);
        theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
        const size = () => {
          const f = fitted(el.clientWidth, el.clientHeight);
          if (!f) return;
          const first = fit.current === 1;
          const was = fit.current;
          fit.current = f;
          look(first ? gridEye(f) : { ...eye.current, k: (eye.current.k * f) / was });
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
            slow = performance.now() - t > 400;
          });
        };
        const draw = () => {
          raf = requestAnimationFrame(draw);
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
          const px = Math.min(devicePixelRatio, 2);
          const [w, h] = [Math.round(el.clientWidth * px), Math.round(el.clientHeight * px)];
          if (!w || !h) return;
          const at = { ...eye.current, k: eye.current.k * px };
          if (t - moved.current < 140) {
            rest.current = null;
            set = false;
            s.view(at, w, h);
            s.walkers(now.current.before ? [] : everyone(now.current.walkers, now.current.busy, townNow()).filter((p) => !p.indoors).map((p) => ({ x: p.p[0], y: p.p[1], a: p.a, step: p.gone / 1.5, still: !p.walking })));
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
            const people = s.sprites(at, clamp(at.k, 12, 40));
            s.view(at, w, h);
            const nw = Math.min(900, w);
            const nh = Math.round((nw * h) / w);
            rest.current = { near: { w: nw, h: nh, d: s.near(nw, nh) }, sight: s.sight(), people };
            wait();
            return;
          }
          if (s.passes < (slow ? 5 : REST)) {
            s.pass();
            // the still takes over from the moving picture once it is the better one
            if (s.passes > 2) s.show();
            wait();
          }
        };
        const people = (sight: Sight) => {
          const n = now.current;
          const c = sky.current;
          if (!c) return;
          const r = rest.current;
          const [w, h] = [el.clientWidth, el.clientHeight];
          const all: Walker[] = n.before ? [] : everyone(n.walkers, n.busy, townNow());
          const ctx = c.getContext("2d")!;
          if (r) {
            const px = Math.min(devicePixelRatio, 2);
            const [cw, ch] = [Math.round(w * px), Math.round(h * px)];
            if (c.width !== cw || c.height !== ch) {
              c.width = cw;
              c.height = ch;
            }
            paintPeople(ctx, { w: cw, h: ch, k: eye.current.k * px, ...r, picked: n.picked, ink: getComputedStyle(c).color }, all);
          } else ctx.clearRect(0, 0, c.width, c.height);
          placeTags(tags.current, all, (p) => {
            const q = sight(p.p[0], p.p[1], 2.1);
            return q.x > 0 && q.x < 1 && q.y > 0 && q.y < 1 ? { x: q.x * w, y: q.y * h } : null;
          }, n.names);
        };
        const tick = () => rest.current && people(rest.current.sight);
        if (stillMotion()) {
          const t = window.setInterval(tick, 1000);
          off = () => clearInterval(t);
        } else off = onCityClock(tick);
        raf = requestAnimationFrame(draw);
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
      goOn();
      cancelAnimationFrame(raf);
      off();
      studio.current?.dispose();
      studio.current = null;
      rest.current = null;
      canvas.remove();
    };
  }, [model, look]);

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
  const goTo = (b: CityBuilding) => {
    setMark(b.id);
    flyTo({ x: b.pos[0], y: b.pos[1], k: Math.max(eye.current.k, fit.current * 2.4) });
  };
  const follow = (id: string | null) => {
    setPicked(id);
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
  const lives = shown ? city.citizens.filter((c) => c.home === shown.id).map((c) => c.name) : [];
  const works = shown ? city.citizens.filter((c) => c.work === shown.id).map((c) => c.name) : [];
  return (
    <div className="city-within">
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
          setMark(buildingAt(at(e))?.id ?? null);
          setPicked(null);
        }}
        onPointerCancel={() => void (drag.current = null)}
        onPointerLeave={() => setHover(null)}
      >
        <canvas ref={sky} className="town-sky" aria-hidden />
        <TownTags city={city} ref={tags} picked={picked} onPick={(id) => setPicked(picked === id ? null : id)} />
        {hover && hover.b.id !== mark && (
          <HoverName {...hover} />
        )}
        {fail && <p className="city-open">This window can’t draw the town: {fail}</p>}
        <div className="city-bar town-turns" role="group" aria-label="Walk round it">
          <button type="button" onClick={() => turnBy(-45)}>
            Turn left
          </button>
          <button type="button" onClick={() => flyTo({ ...gridEye(fit.current) }, 780)}>
            Whole town
          </button>
          <button type="button" onClick={() => turnBy(45)}>
            Turn right
          </button>
        </div>
        {shown && (
          <article className="city-mark" data-city-mark={shown.id}>
            <header>
              <b>{shown.name}</b>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setMark(null)}>
                ✕
              </button>
            </header>
            <p className="city-dim">
              {CITY_BUILDINGS[shown.kind].label}
              {shown.form && `, ${TOWN_FORMS[shown.form.kind].about}`}. Raised by {shown.by.name}, {agoWords(shown.at)}.
            </p>
            {shown.why && <p>{shown.why}</p>}
            {lives.length > 0 && <p className="city-dim">Home to {list(lives)}.</p>}
            {works.length > 0 && <p className="city-dim">{list(works)} work{works.length === 1 ? "s" : ""} here.</p>}
          </article>
        )}
        {stops.length > 2 && (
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
      <CitySide city={city} name={name} ways={ways} actions={actions} onGo={goTo} picked={picked} onPick={follow} whereabouts={whereabouts} />
    </div>
  );
}

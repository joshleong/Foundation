/**
 * A town on the grid: its picture, put together from tiles as a map is (sheet.ts), lying on its section with no ground
 * of its own, and the people in it over that, each with a name and where they are going once one is near enough to read.
 */
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { isSessionTown, type City, type CityBuilding, type CodeSession } from "@foundation/protocol";
import { whenCalm } from "../../lib/calm";
import { useCrew } from "../../lib/crewWatch";
import { useOnScreen } from "../../panels/PanelView";
import { onCityClock, stillMotion } from "../life";
import { buildTown, type TownModel } from "./build";
import { readTownLook } from "./look";
import { paintLife, type Walker } from "./people";
import { Sheet } from "./sheet";
import { isUp, nextStep, stepOf } from "./site";
import { askFor, figuresOf, nearOf, type Light } from "./shot";
import { handed, useAtWork } from "./nets";
import { outlineOf, pathOf } from "./outline";
import { trafficOf, type Rolling, type Taken } from "./traffic";
import { cutOf } from "./tiles";
import { fitted, frameOf, sightOf } from "./view";
import { walkersOf, type Walkers } from "./walk";

const SLICE_MS = 7;
export const roomLight = (el: Element): Light => (el.closest(".f-day") ? "day" : el.closest(".f-night") || document.documentElement.classList.contains("is-night") ? "night" : "day");
/** seconds by the wall clock: everyone who looks sees the same day */
export const townNow = () => Date.now() / 1000;

/** are there pixels enough a metre to make out a pod or a train */
export const seesWheels = (k: number) => k / Math.min(window.devicePixelRatio, 2.5) > 0.9;

/** what its picture is made of: a memory kept or a citizen settled is no reason to draw it again */
const madeOf = (c: City, now: number) => JSON.stringify([c.id, c.head.work, c.head.deep, c.lands, c.streets, c.buildings.map((b) => [b.id, b.pos, b.angle, b.form, stepOf(b, now)])]);
/** the time its buildings are drawn at: it goes on when one of them is a step further */
function useBuiltAt(city: City): number {
  const [at, setAt] = useState(Date.now);
  useEffect(() => {
    const now = Date.now();
    const next = nextStep(city.buildings, now);
    if (next === null) return;
    const t = window.setTimeout(() => setAt(Date.now()), Math.min(2 ** 30, next - now + 60));
    return () => clearTimeout(t);
  }, [city.buildings, at]);
  return at;
}
const models = new Map<string, { sig: string; model: TownModel }>();
/** the town as solids, worked out a few milliseconds at a time */
export function useTownModel(city: City, on: boolean): { model: TownModel | null; sig: string } {
  const now = useBuiltAt(city);
  const sig = useMemo(() => madeOf(city, now), [city, now]);
  const [had, setHad] = useState(() => models.get(city.id));
  useEffect(() => {
    if (!on) return;
    const kept = models.get(city.id);
    if (kept?.sig === sig) return setHad(kept);
    let live = true;
    const steps = buildTown(city, now);
    const go = () => {
      if (!live) return;
      const until = performance.now() + SLICE_MS;
      for (;;) {
        const r = steps.next();
        if (r.done) {
          const now = { sig, model: r.value };
          models.set(city.id, now);
          return setHad(now);
        }
        if (performance.now() > until) break;
      }
      setTimeout(go, 4);
    };
    const cancel = whenCalm(go);
    return () => {
      live = false;
      cancel();
    };
  }, [sig, on]); // eslint-disable-line react-hooks/exhaustive-deps
  return { model: had?.model ?? null, sig: had?.sig ?? "" };
}

/** everyone's day, begun again only when who lives there or what stands changes */
export function useWalkers(city: City): Walkers {
  const now = useBuiltAt(city);
  const sig = `${madeOf(city, now)}${JSON.stringify(city.citizens.map((z) => [z.id, z.home, z.work, z.stays]))}`;
  // no one goes to a house that is not there yet
  return useMemo(() => walkersOf({ ...city, buildings: city.buildings.filter((b) => isUp(b, now)) }), [sig]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** what runs in it, on the one clock */
export function useRolling(city: City): (t: number, handed?: Taken) => Rolling[] {
  const sig = madeOf(city, 0);
  return useMemo(() => {
    const all = trafficOf(city);
    return (t: number, by?: Taken) => all.at(t, by);
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** which citizens are at work on this grid now, by their seats */
export function useBusy(city: City): ReadonlySet<string> {
  const crew = useCrew();
  const key = city.citizens.filter((z) => z.session?.working || crew.some((p) => p.crew.status === "working" && p.crew.seatId && (p.crew.seatId === z.seat || p.crew.seatId === z.id))).map((z) => z.id).join("\n");
  return useMemo(() => new Set(key.split("\n").filter(Boolean)), [key]);
}
export const everyone = (w: Walkers, busy: ReadonlySet<string>, t: number): Walker[] => w.ids.flatMap((id) => {
  const at = w.at(id, t, busy.has(id));
  return at ? [{ id, ...at }] : [];
});

/** put a name where its citizen is; `k`: the host's pixels to a picture's width and height */
export function placeTags(host: HTMLElement | null, all: readonly Walker[], place: (w: Walker) => { x: number; y: number } | null, names: ReadonlyMap<string, string>) {
  const by = new Map(all.map((w) => [w.id, w]));
  host?.querySelectorAll<HTMLElement>("[data-citizen]").forEach((tag) => {
    const w = by.get(tag.dataset.citizen!);
    const q = w && !w.indoors ? place(w) : null;
    tag.style.visibility = q ? "" : "hidden";
    if (!w || !q) return;
    tag.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px) scale(var(--unzoom, 1))`;
    const says = tag.dataset.says ?? (w.walking ? `to ${names.get(w.place) ?? ""}` : "");
    const small = tag.querySelector("small")!;
    if (small.textContent !== says) small.textContent = says;
  });
}
/** `open`: the floor whose roof is off. Of those who stay in, only the ones on it can be seen */
export const TownTags = ({ city, ref, picked, open, onPick }: { city: City; ref: React.Ref<HTMLDivElement>; picked?: string | null; open?: { id: string; level: number } | null; onPick?: (id: string) => void }) => (
  <div ref={ref} className="town-tags" data-pick={onPick ? "" : undefined}>
    {city.citizens.filter((z) => z.stays !== "in" || (z.work === open?.id && z.desk?.floor === open?.level)).map((z) => (
      <span key={z.id} data-citizen={z.id} data-says={z.session?.waiting ? "waiting for you" : undefined} data-session={z.session ? "" : undefined} className={picked === z.id ? "is-on" : ""} onClick={onPick && (() => onPick(z.id))}>
        <b>{z.name}</b>
        <small />
      </span>
    ))}
  </div>
);

/** how near a press must be to someone, pixels */
export const REACH = 16;
/** at most this many of an office's agents are named over it */
const NAMED = 3;
/** over each office of a town of sessions: its project, and who is at work in it now */
function Projects({ city, at, onSession, onBuilding }: { city: City; at: (b: CityBuilding) => React.CSSProperties; onSession?: (s: CodeSession) => void; onBuilding?: (id: string) => void }) {
  return (
    <div className="town-projects" data-ink-kept>
      {city.buildings.filter((b) => b.project).map((b) => {
        const all = city.citizens.flatMap((z) => (z.session && z.work === b.id ? z.session : []));
        const on = all.filter((s) => s.working || s.waiting);
        return (
          <div key={b.id} className="town-project" data-project={b.id} data-on={on.length ? "" : undefined} style={at(b)}>
            <button type="button" onClick={() => onBuilding?.(b.id)} aria-label={`${b.name}, ${all.length} sessions${on.length ? `, ${on.length} at work` : ""}: go in`}>
              <b>{b.name}</b>
              <small>{all.length}</small>
            </button>
            {on.slice(0, NAMED).map((s) => (
              <button key={`${s.tool}/${s.id}`} type="button" className="town-agent" data-waiting={s.waiting || undefined} data-tip={`${s.title}, ${s.waiting ? "waiting for you" : "running"}`} onClick={() => onSession?.(s)}>
                <span>{s.title}</span>
              </button>
            ))}
            {on.length > NAMED && <small>and {on.length - NAMED} more</small>}
          </div>
        );
      })}
    </div>
  );
}

export const TownPlate = memo(function TownPlate({ city, onSession, onBuilding, children }: { city: City; onSession?: (s: CodeSession) => void; onBuilding?: (id: string) => void; children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const sky = useRef<HTMLCanvasElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const pictures = { day: useRef<HTMLCanvasElement>(null), night: useRef<HTMLCanvasElement>(null) };
  const sheet = useRef<Sheet | null>(null);
  const paint = useRef(() => {});
  // where the pointer is on the whole of its picture, 0 to 1, while it is over it
  const by = useRef<{ x: number; y: number } | null>(null);
  const seen = useOnScreen(host, 0.04);
  const { model, sig } = useTownModel(city, true);
  const walkers = useWalkers(city);
  const busy = useBusy(city);
  const rolling = useRolling(city);
  const [light, setLight] = useState<Light>("day");
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [fail, setFail] = useState("");
  const names = useMemo(() => new Map(city.buildings.map((b) => [b.id, b.name])), [city.buildings]);
  const { deep, work } = city.head;
  const cut = useMemo(() => cutOf(frameOf({ head: { deep, work } as City["head"] })), [deep, work]);
  const { frame } = cut;
  const sight = useMemo(() => sightOf(frame), [frame]);
  const k = fitted(size.w, size.h, frame);
  // the line round it, for when it is picked or an agent works in it
  const outline = useMemo(() => (model ? pathOf(outlineOf(city, model.trees, frame)) : ""), [model, frame]); // eslint-disable-line react-hooks/exhaustive-deps
  const atWork = useAtWork(city.id);

  useEffect(() => {
    const el = host.current!;
    const lit = () => setLight(roomLight(el));
    lit();
    const theme = new MutationObserver(lit);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    const s = (sheet.current = new Sheet({ id: city.id, cut }, el.querySelector<HTMLElement>(".town-ground")!, { day: pictures.day.current!, night: pictures.night.current! }, () => paint.current()));
    return () => {
      theme.disconnect();
      ro.disconnect();
      s.close();
      sheet.current = null;
    };
  }, [city.id, cut]); // eslint-disable-line react-hooks/exhaustive-deps

  // its tiles, in the room's light
  useEffect(() => {
    const s = sheet.current;
    if (!s || !model || !k) return;
    s.set(light, sig);
    return askFor({
      id: city.id,
      cut,
      walked: true,
      model,
      sig,
      look: readTownLook,
      wants: () => s.wants(),
      seen: () => s.seen(),
      onTile() {
        setFail("");
        s.fresh();
      },
      onFail: setFail,
    });
  }, [model, sig, light, k, city.id, cut]);

  // the people, on the cities' one clock; still where a person asked for stillness
  useEffect(() => {
    if (!seen || !size.w || !model) return;
    const c = sky.current!;
    const ctx = c.getContext("2d")!;
    const draw = () => {
      const s = sheet.current;
      const win = s?.window;
      const near = nearOf(model);
      const figures = figuresOf(light);
      if (!s?.shown || !win || !near || !figures || s.shown !== light) return;
      // from far off there is no one to be seen, and from farther still nothing that runs
      const far = !seesWheels(win.k);
      if (far && !c.width) return;
      const f = far ? 0 : Math.min(1, 22 / win.k);
      const [w, h] = [Math.round(win.w * f), Math.round(win.h * f)];
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      if (far) return;
      const p = win.part;
      Object.assign(c.style, { left: `${p.x0 * 100}%`, top: `${p.y0 * 100}%`, width: `${(p.x1 - p.x0) * 100}%`, height: `${(p.y1 - p.y0) * 100}%` });
      const all = c.parentElement!.dataset.near === "0" ? [] : everyone(walkers, busy, townNow());
      const [W, H] = [w / (p.x1 - p.x0), h / (p.y1 - p.y0)];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.setTransform(1, 0, 0, 1, -p.x0 * W, -p.y0 * H);
      const css = getComputedStyle(c);
      paintLife(ctx, { w: W, h: H, k: W / frame.w, near, sight, figures, ink: css.color, by: by.current && { x: by.current.x * W, y: by.current.y * H }, lamp: light === "night" ? css.getPropertyValue("--town-night-lamp") : undefined }, all, rolling(townNow(), handed));
      placeTags(tags.current, all, (z) => {
        const q = sight(z.p[0], z.p[1], 2);
        return { x: q.x * frame.w * k, y: q.y * frame.h * k };
      }, names);
    };
    paint.current = draw;
    if (!stillMotion()) return onCityClock(draw);
    const t = setInterval(draw, 1000);
    return () => clearInterval(t);
  }, [seen, model, light, walkers, busy, rolling, size.w, size.h, k, names, frame, sight]);

  const place = { width: frame.w * k, height: frame.h * k, left: (size.w - frame.w * k) / 2, top: (size.h - frame.h * k) / 2 };
  // a map's names for the parts of a town, between the whole of it and its people
  const quarters = useMemo(() => city.lands.filter((l) => l.kind === "quarter" && l.shape.length > 2).map((l) => {
    const mid = (i: 0 | 1) => l.shape.reduce((s, p) => s + p[i], 0) / l.shape.length;
    const q = sight(mid(0), mid(1), 0);
    return { id: l.id, name: l.name, at: { left: `${q.x * 100}%`, top: `${q.y * 100}%` } };
  }), [city.lands, sight]);
  return (
    <div
      ref={host}
      className="city-plate is-open is-town"
      data-city-plate={city.id}
      onPointerMove={(e) => {
        const r = e.currentTarget.querySelector(".town-ground")!.getBoundingClientRect();
        by.current = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
      }}
      onPointerLeave={() => void (by.current = null)}
      onClick={(e) => {
        // a press on someone in a town of sessions opens theirs
        if (!onSession || (e.target as Element).closest("button, .town-tags span") || !by.current || !seesWheels(sheet.current?.window?.k ?? 0)) return;
        const r = e.currentTarget.querySelector(".town-ground")!.getBoundingClientRect();
        const near = everyone(walkers, busy, townNow()).filter((w) => !w.indoors).map((w) => {
          const q = sight(w.p[0], w.p[1], 1);
          return { w, d: Math.hypot((q.x - by.current!.x) * r.width, (q.y - by.current!.y) * r.height) };
        }).sort((a, b) => a.d - b.d)[0];
        const s = near && near.d < REACH && city.citizens.find((z) => z.id === near.w.id)?.session;
        if (s) onSession(s);
      }}
    >
      <div className="town-ground" data-of={city.head.of} style={place}>
        <svg className={`town-outline${atWork ? " is-at-work" : ""}`} viewBox={`0 0 ${frame.w} ${frame.h}`} aria-hidden>
          <path className="town-outline-glow" d={outline} />
          <path className="town-outline-line" d={outline} />
        </svg>
        <canvas ref={pictures.day} data-light="day" width={0} height={0} aria-hidden />
        <canvas ref={pictures.night} data-light="night" width={0} height={0} aria-hidden />
        <canvas ref={sky} className="town-sky" aria-hidden />
        <div className="town-quarters">
          {!isSessionTown(city) && quarters.map((q) => (
            <span key={q.id} style={q.at}>
              {q.name}
            </span>
          ))}
        </div>
        <TownTags city={city} ref={tags} onPick={onSession && ((id) => {
          const s = city.citizens.find((z) => z.id === id)?.session;
          if (s) onSession(s);
        })} />
        {isSessionTown(city) && (
          <Projects
            city={city}
            onSession={onSession}
            onBuilding={onBuilding}
            at={(b) => {
              const q = sight(b.pos[0], b.pos[1], (b.form?.h ?? 6) + 1.5);
              return { left: `${q.x * 100}%`, top: `${q.y * 100}%` };
            }}
          />
        )}
      </div>
      {fail && <p className="city-open">This window can’t draw the town: {fail}</p>}
      {children}
    </div>
  );
});

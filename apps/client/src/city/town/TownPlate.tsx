/**
 * A town on the grid: its picture (shot.ts), lying on its section with no ground of its own, and the people in it over
 * that, each with a name and where they are going. Day and night are two pictures and `--night` fades the one into the
 * other, as a city's do (CityPlate).
 */
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { City } from "@foundation/protocol";
import { whenCalm } from "../../lib/calm";
import { useCrew } from "../../lib/crewWatch";
import { useOnScreen } from "../../panels/PanelView";
import { onCamera } from "../../state/camera";
import { onCityClock, stillMotion } from "../life";
import { buildTown, type TownModel } from "./build";
import { readTownLook } from "./look";
import { paintPeople, type Walker } from "./people";
import { shoot, type Shot } from "./shot";
import { fitted, gridEye, SEEN } from "./view";
import { walkersOf, type Walkers } from "./walk";

const SLICE_MS = 7;
/** the widths a town is drawn at: enough for the pixels it is shown on, and no more */
const WIDTHS = [480, 960, 1440, 1920, 2600];
export type Light = "day" | "night";
export const roomLight = (el: Element): Light => (el.closest(".f-day") ? "day" : el.closest(".f-night") || document.documentElement.classList.contains("is-night") ? "night" : "day");
/** seconds by the wall clock: everyone who looks sees the same day */
export const townNow = () => Date.now() / 1000;

/** what its picture is made of: a memory kept or a citizen settled is no reason to draw it again */
const madeOf = (c: City) => JSON.stringify([c.id, c.head.work, c.lands, c.streets, c.buildings.map((b) => [b.id, b.pos, b.angle, b.form])]);
const models = new Map<string, { sig: string; model: TownModel }>();
/** the town as solids, worked out a few milliseconds at a time */
export function useTownModel(city: City, on: boolean): TownModel | null {
  const sig = useMemo(() => madeOf(city), [city]);
  const [had, setHad] = useState(() => models.get(city.id));
  useEffect(() => {
    if (!on) return;
    const kept = models.get(city.id);
    if (kept?.sig === sig) return setHad(kept);
    let live = true;
    const steps = buildTown(city);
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
  return had?.model ?? null;
}

/** everyone's day, begun again only when who lives there or what stands changes */
export function useWalkers(city: City): Walkers {
  const sig = `${madeOf(city)}${JSON.stringify(city.citizens.map((z) => [z.id, z.home, z.work]))}`;
  return useMemo(() => walkersOf(city), [sig]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** which citizens are at work on this grid now, by their seats */
export function useBusy(city: City): ReadonlySet<string> {
  const crew = useCrew();
  const key = city.citizens.filter((z) => crew.some((p) => p.crew.status === "working" && p.crew.seatId && (p.crew.seatId === z.seat || p.crew.seatId === z.id))).map((z) => z.id).join("\n");
  return useMemo(() => new Set(key.split("\n").filter(Boolean)), [key]);
}
export const everyone = (w: Walkers, busy: ReadonlySet<string>, t: number): Walker[] => w.ids.flatMap((id) => {
  const at = w.at(id, t, busy.has(id));
  return at ? [{ id, ...at }] : [];
});

/** put a name where its citizen is; `k`: the host's pixels to a picture's width and height */
export function placeTags(host: HTMLElement | null, all: readonly Walker[], place: (w: Walker) => { x: number; y: number } | null, names: ReadonlyMap<string, string>) {
  host?.querySelectorAll<HTMLElement>("[data-citizen]").forEach((tag) => {
    const w = all.find((x) => x.id === tag.dataset.citizen);
    const q = w && !w.indoors ? place(w) : null;
    tag.style.visibility = q ? "" : "hidden";
    if (!w || !q) return;
    tag.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px)`;
    const says = w.walking ? `to ${names.get(w.place) ?? ""}` : "";
    const small = tag.querySelector("small")!;
    if (small.textContent !== says) small.textContent = says;
  });
}
export const TownTags = ({ city, ref, picked, onPick }: { city: City; ref: React.Ref<HTMLDivElement>; picked?: string | null; onPick?: (id: string) => void }) => (
  <div ref={ref} className="town-tags">
    {city.citizens.map((z) => (
      <span key={z.id} data-citizen={z.id} className={picked === z.id ? "is-on" : ""} onClick={onPick && (() => onPick(z.id))}>
        <b>{z.name}</b>
        <small />
      </span>
    ))}
  </div>
);

export const TownPlate = memo(function TownPlate({ city, children }: { city: City; children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const sky = useRef<HTMLCanvasElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const shot = useRef<{ light: Light; shot: Shot } | null>(null);
  const seen = useOnScreen(host, 0.04);
  const model = useTownModel(city, seen);
  const walkers = useWalkers(city);
  const busy = useBusy(city);
  const [light, setLight] = useState<Light>("day");
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [width, setWidth] = useState(0);
  const [fail, setFail] = useState("");
  const names = useMemo(() => new Map(city.buildings.map((b) => [b.id, b.name])), [city.buildings]);

  useEffect(() => {
    const el = host.current!;
    const lit = () => setLight(roomLight(el));
    lit();
    const theme = new MutationObserver(lit);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => {
      theme.disconnect();
      ro.disconnect();
    };
  }, []);

  // how many pixels it is shown on; asked again when the grid's camera rests
  useEffect(() => {
    if (!seen || !size.w) return;
    let cancel = () => {};
    let timer = 0;
    const fit = () => {
      const el = host.current!;
      const shown = (el.getBoundingClientRect().width / el.clientWidth) * fitted(size.w, size.h) * SEEN.w * Math.min(devicePixelRatio, 2);
      const want = WIDTHS.find((w) => w >= shown * 0.92) ?? WIDTHS[WIDTHS.length - 1];
      setWidth((had) => (want > had || want * 3 < had ? want : had));
    };
    fit();
    const off = onCamera(() => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        cancel();
        cancel = whenCalm(fit);
      }, 160);
    });
    return () => {
      off();
      cancel();
      clearTimeout(timer);
    };
  }, [seen, size]);

  // its picture, in the room's light
  useEffect(() => {
    const el = host.current;
    if (!model || !seen || !width || !el) return;
    let stop = () => {};
    let fade = 0;
    const cancel = whenCalm(() => {
      stop = shoot({
        id: city.id,
        model,
        look: readTownLook(light),
        night: light === "night",
        w: width,
        eye: gridEye(width / SEEN.w),
        seen() {
          const r = el.getBoundingClientRect();
          return Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
        },
        onFail: setFail,
        onPicture(s, done) {
          const c = el.querySelector<HTMLCanvasElement>(`canvas[data-light="${light}"]`)!;
          // a first quick one only where there is none yet
          if (!done && c.dataset.baked) return;
          c.width = s.picture.width;
          c.height = s.picture.height;
          c.getContext("2d")!.drawImage(s.picture, 0, 0);
          c.dataset.baked = "1";
          shot.current = { light, shot: s };
          setFail("");
          if (!done) return;
          el.dataset.baked = light;
          const other = el.querySelector<HTMLCanvasElement>(`canvas[data-light="${light === "day" ? "night" : "day"}"]`)!;
          fade = window.setTimeout(() => {
            other.width = other.height = 0;
            delete other.dataset.baked;
          }, 1800);
        },
      });
    });
    return () => {
      cancel();
      stop();
      clearTimeout(fade);
    };
  }, [model, width, light, seen, city.id]);

  // the people, on the cities' one clock; still where a person asked for stillness
  const k = fitted(size.w, size.h);
  useEffect(() => {
    if (!seen || !size.w) return;
    const c = sky.current!;
    const ctx = c.getContext("2d")!;
    const frame = () => {
      const s = shot.current?.shot;
      if (!s) return;
      const all = everyone(walkers, busy, townNow());
      const w = Math.min(1920, s.picture.width);
      const h = Math.round((w * SEEN.h) / SEEN.w);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      paintPeople(ctx, { w, h, k: w / SEEN.w, near: s.near, sight: s.sight, people: s.people, ink: getComputedStyle(c).color }, all);
      placeTags(tags.current, all, (p) => {
        const q = s.sight(p.p[0], p.p[1], 2);
        return { x: q.x * SEEN.w * k, y: q.y * SEEN.h * k };
      }, names);
    };
    if (!stillMotion()) return onCityClock(frame);
    const t = setInterval(frame, 1000);
    return () => clearInterval(t);
  }, [seen, walkers, busy, size.w, size.h, k, names]);

  const place = { width: SEEN.w * k, height: SEEN.h * k, left: (size.w - SEEN.w * k) / 2, top: (size.h - SEEN.h * k) / 2 };
  return (
    <div ref={host} className="city-plate is-open is-town" data-city-plate={city.id}>
      <div className="town-ground" style={place}>
        <canvas data-light="day" width={0} height={0} aria-hidden />
        <canvas data-light="night" width={0} height={0} aria-hidden />
        <canvas ref={sky} className="town-sky" aria-hidden />
        <TownTags city={city} ref={tags} />
      </div>
      {fail && <p className="city-open">This window can’t draw the town: {fail}</p>}
      {children}
    </div>
  );
});

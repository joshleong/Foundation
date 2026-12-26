/**
 * A city's picture, from above: the still plate (draw.ts), baked in slices once the camera rests, and what moves over
 * it (life.ts). Day and night are two pictures and `--night` fades the one into the other, so it turns with the orb;
 * only the one in the room now is kept.
 *
 * On the grid it shows the whole ground, and lies `open` on its section: no plate, no edge, only what was made and a
 * little of the ground round it. Given a `view` it can be moved about in: the whole plate lies under as the
 * camera moves, and a sharp one of just what is in view is laid over it when it rests.
 */

import { memo, useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { CITY_H, CITY_W, type City, type CityWay, type Pt } from "@foundation/protocol";
import { whenCalm } from "../lib/calm";
import { useOnScreen } from "../panels/PanelView";
import { onCamera } from "../state/camera";
import { groundMask, paint, readLooks, type Light, type Looks, type View } from "./draw";
import { cityNow, makeLife, onCityClock, stillMotion, type Life } from "./life";
import { planSteps, type CityPlan } from "./plan";
import "./city.css";

/** where one looks: the middle in metres, and CSS pixels a metre */
export interface Look {
  cx: number;
  cy: number;
  k: number;
}
export interface PlateHandle {
  /** where on the ground a point of the screen is */
  ground(clientX: number, clientY: number): Pt | null;
  plan(): CityPlan | null;
}

const SLICE_MS = 7;
/** the widths a plate is painted at: enough for the pixels it is shown on, and no more */
const WIDTHS = [400, 800, 1200, 1800, 2600];
const nightOf = (el: Element) => Number(getComputedStyle(el).getPropertyValue("--night")) || 0;
const roomLight = (el: Element): Light => (el.closest(".f-day") ? "day" : el.closest(".f-night") || document.documentElement.classList.contains("is-night") ? "night" : "day");

/** run a generator a few milliseconds a frame; returns the way to stop it */
function inSlices<T>(steps: Generator<void, T>, done: (r: T) => void): () => void {
  let live = true;
  const go = () => {
    if (!live) return;
    const until = performance.now() + SLICE_MS;
    for (;;) {
      const r = steps.next();
      if (r.done) return done(r.value);
      if (performance.now() > until) break;
    }
    setTimeout(go, 4);
  };
  go();
  return () => void (live = false);
}

/** put a baked picture on the plate, and let the other light's go once it has faded */
function show(host: HTMLElement, name: "whole" | "near", light: Light, from: HTMLCanvasElement, at: View) {
  const layer = host.querySelector<HTMLElement>(`[data-layer="${name}"]`);
  const el = layer?.querySelector<HTMLCanvasElement>(`[data-light="${light}"]`);
  if (!layer || !el) return;
  el.width = from.width;
  el.height = from.height;
  el.getContext("2d")!.drawImage(from, 0, 0);
  // the layer lies on the ground it shows, in metres; its view moves it (city.css, --k)
  el.style.left = `${at.cx - at.w / at.k / 2}px`;
  el.style.top = `${at.cy - at.h / at.k / 2}px`;
  el.style.width = `${at.w / at.k}px`;
  el.style.height = `${at.h / at.k}px`;
  el.dataset.baked = "1";
}
const drop = (el: HTMLCanvasElement) => {
  el.width = el.height = 0;
  delete el.dataset.baked;
};

interface Props {
  city: City;
  ways?: readonly CityWay[];
  /** absent: the whole ground, fitted */
  view?: Look;
  children?: ReactNode;
  /** it lies on what is under it: its ground fades out where nothing was made */
  open?: boolean;
  /** citizens' names beside them */
  names?: boolean;
  onBaked?: () => void;
  ref?: Ref<PlateHandle>;
}

export const CityPlate = memo(function CityPlate({ city, ways, view, open = false, children, names, onBaked, ref }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const sky = useRef<HTMLCanvasElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const planNow = useRef<CityPlan | null>(null);
  const lifeNow = useRef<Life | null>(null);
  const looks = useRef<Looks | null>(null);
  const viewNow = useRef(view);
  viewNow.current = view;
  const baked = useRef(onBaked);
  baked.current = onBaked;
  const seen = useOnScreen(host, 0.04);
  const [plan, setPlan] = useState<CityPlan | null>(null);
  const [light, setLight] = useState<Light>("day");
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [width, setWidth] = useState(0);
  const wayKey = [...new Set(ways)].sort().join();

  const lookAt = (): Look | null => {
    const el = host.current;
    if (!el?.clientWidth) return null;
    return viewNow.current ?? { cx: CITY_W / 2, cy: CITY_H / 2, k: (open ? Math.min : Math.max)(el.clientWidth / CITY_W, el.clientHeight / CITY_H) };
  };
  useImperativeHandle(ref, () => ({
    ground(x, y) {
      const el = host.current;
      const v = lookAt();
      if (!el || !v) return null;
      const r = el.getBoundingClientRect();
      const s = r.width / el.clientWidth;
      return [v.cx + (x - r.left - r.width / 2) / s / v.k, v.cy + (y - r.top - r.height / 2) / s / v.k];
    },
    plan: () => planNow.current,
  }));

  // the room's light, and the plate's size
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
      const shown = host.current!.getBoundingClientRect().width * Math.min(devicePixelRatio, 2);
      const want = WIDTHS.find((w) => w >= shown * 0.92) ?? WIDTHS[WIDTHS.length - 1];
      // smaller is only worth another painting when it is much smaller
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

  // the plan, whenever the city changes
  useEffect(() => {
    if (!seen) return;
    let stop = () => {};
    const cancel = whenCalm(() => {
      stop = inSlices(planSteps(city), (p) => {
        planNow.current = p;
        setPlan(p);
      });
    });
    return () => {
      cancel();
      stop();
    };
  }, [city, seen]);
  useEffect(() => {
    lifeNow.current = plan ? makeLife(city, plan, new Set(wayKey.split(",").filter(Boolean) as CityWay[])) : null;
  }, [plan, wayKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // what of its ground is there, for the still picture and for what moves over it
  const mask = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const w = 400;
    const goes = wayKey.split(",");
    mask.current = plan && open ? groundMask(plan, { cx: CITY_W / 2, cy: CITY_H / 2, k: w / CITY_W, w, h: (w * CITY_H) / CITY_W }, { road: goes.includes("highway"), rail: goes.includes("rail") }) : null;
  }, [plan, open, wayKey]);

  // the whole ground, in the room's light
  useEffect(() => {
    const el = host.current;
    if (!plan || !seen || !width || !el) return;
    let stop = () => {};
    let fade = 0;
    const cancel = whenCalm(() => {
      looks.current = readLooks();
      const v: View = { cx: CITY_W / 2, cy: CITY_H / 2, k: width / CITY_W, w: width, h: Math.round((width * CITY_H) / CITY_W) };
      const c = document.createElement("canvas");
      c.width = v.w;
      c.height = v.h;
      stop = inSlices(paint(c.getContext("2d")!, plan, v, looks.current, light, mask.current ?? undefined), () => {
        show(el, "whole", light, c, v);
        el.dataset.baked = light;
        baked.current?.();
        const other = el.querySelector<HTMLCanvasElement>(`[data-layer="whole"] [data-light="${light === "day" ? "night" : "day"}"]`);
        if (other?.dataset.baked) fade = window.setTimeout(() => drop(other), 1800);
      });
    });
    return () => {
      cancel();
      stop();
      clearTimeout(fade);
    };
  }, [plan, width, light, seen, open, wayKey]);

  // close to: what is in view, sharp, once it rests
  const near = view && size.w > 0 && view.k > (size.w / CITY_W) * 1.05;
  useEffect(() => {
    const el = host.current;
    if (!el || !plan || !view || !size.w) return;
    const layer = el.querySelector<HTMLElement>('[data-layer="near"]')!;
    if (!near) {
      layer.querySelectorAll("canvas").forEach(drop);
      return;
    }
    let stop = () => {};
    const timer = setTimeout(() => {
      looks.current ??= readLooks();
      const px = Math.min(devicePixelRatio, 2);
      const v: View = { cx: view.cx, cy: view.cy, k: view.k * px, w: Math.round(size.w * px), h: Math.round(size.h * px) };
      const c = document.createElement("canvas");
      c.width = v.w;
      c.height = v.h;
      stop = inSlices(paint(c.getContext("2d")!, plan, v, looks.current, light), () => {
        show(el, "near", light, c, v);
        layer.querySelectorAll<HTMLCanvasElement>("canvas").forEach((o) => o.dataset.light !== light && drop(o));
      });
    }, 140);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [plan, light, near, view?.cx, view?.cy, view?.k, size.w, size.h]); // eslint-disable-line react-hooks/exhaustive-deps

  // what moves, on the cities' one clock; still where a person asked for stillness
  useEffect(() => {
    if (!seen || !plan) return;
    const c = sky.current!;
    const ctx = c.getContext("2d")!;
    let night = 0;
    let n = 0;
    const frame = (t: number) => {
      const el = host.current;
      const v = lookAt();
      const life = lifeNow.current;
      if (!el || !v || !life) return;
      looks.current ??= readLooks();
      if (n++ % 6 === 0) night = nightOf(el);
      const px = viewNow.current ? Math.min(devicePixelRatio, 1.5) : Math.min(1, (width || 800) / el.clientWidth);
      const w = Math.round(el.clientWidth * px);
      const h = Math.round(el.clientHeight * px);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      life.draw(ctx, { cx: v.cx, cy: v.cy, k: v.k * px, w, h }, t, night, looks.current);
      if (mask.current) {
        // over the same ground, and no further
        const [gw, gh] = [CITY_W * v.k * px, CITY_H * v.k * px];
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "destination-in";
        ctx.drawImage(mask.current, (w - gw) / 2, (h - gh) / 2, gw, gh);
        ctx.globalCompositeOperation = "source-over";
      }
      tags.current?.querySelectorAll<HTMLElement>("[data-citizen]").forEach((tag) => {
        const p = life.at(tag.dataset.citizen!, t);
        tag.style.visibility = p ? "" : "hidden";
        if (p) tag.style.transform = `translate(${el.clientWidth / 2 + (p[0] - v.cx) * v.k}px, ${el.clientHeight / 2 + (p[1] - v.cy) * v.k}px)`;
      });
    };
    frame(cityNow());
    return stillMotion() ? undefined : onCityClock(frame);
  }, [seen, plan, width, near, view?.k]); // eslint-disable-line react-hooks/exhaustive-deps

  const v = lookAt() ?? { cx: CITY_W / 2, cy: CITY_H / 2, k: size.w / CITY_W || 1 };
  const place = { transform: `translate(${size.w / 2 - v.cx * v.k}px, ${size.h / 2 - v.cy * v.k}px) scale(${v.k})` };
  return (
    <div ref={host} className={`city-plate${open ? " is-open" : ""}`} data-city-plate={city.id}>
      {(["whole", "near"] as const).map((name) => (
        <div key={name} className="city-layer" data-layer={name} style={place} aria-hidden>
          <canvas data-light="day" width={0} height={0} />
          <canvas data-light="night" width={0} height={0} />
        </div>
      ))}
      <canvas ref={sky} className="city-sky" aria-hidden />
      {names && (
        <div ref={tags} className="city-tags">
          {city.citizens.map((z) => (
            <span key={z.id} data-citizen={z.id}>
              <b>{z.name}</b>
            </span>
          ))}
        </div>
      )}
      {children}
    </div>
  );
});

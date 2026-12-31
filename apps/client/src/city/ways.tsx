/**
 * A way between two cities: a highway with its traffic, a railway with its train, a flight as an arc over whatever
 * lies between. It leaves each city where that city's own road or line runs off its ground, or from its airfield, so
 * the two plates join up; with a card in between it takes the wire's ordinary route (AgentLayer PortWires). Move a
 * city and its roads follow. A way is as wide as the roads it joins, at the size its cities stand on the grid.
 */
import { useSyncExternalStore } from "react";
import { boardMaps, CITY_WAY_WORDS, type City, type CityWay, type LinkDoc } from "@foundation/protocol";
import { useActiveBoard } from "../shell/Presence";
import type { WireRoute } from "../shell/routeRegistry";
import { getState, objectWorldRect } from "../state/store";
import { cityNowOn, wayOn } from "./cities";
import { lay, railSides, shown, type Box } from "./routes";
import { coaches, railOf, runOf, setRun, trainAt } from "./town/traffic";
import { SLANT } from "./town/view";
import { CAR, TRAIN } from "./town/wheels";

/** what runs on each way: how many at most, how far apart, how fast (as drawn; a road's are scaled to its cities) */
const TRAFFIC: Record<CityWay, { n: number; gap: number; speed: number }> = { highway: { n: 14, gap: 70, speed: 34 }, rail: { n: 5, gap: 27, speed: 62 }, air: { n: 1, gap: 0, speed: 78 } };

/** where a city's ground lies on the grid: all of it, as large as its place has room for (CityPlate, `open`). Where that
    place is under the card's edge is read once a size, from the card itself: the slot around it has no size of its own */
const insets = new Map<string, { key: string; top: number }>();
function plateBox(id: string, card: Box & { s: number }, city: City): Box {
  const g = shown(city);
  const key = `${Math.round(card.w)}x${Math.round(card.h)}`;
  let had = insets.get(id);
  if (had?.key !== key) {
    const el = document.querySelector<HTMLElement>(`[data-city-plate="${CSS.escape(id)}"]`);
    const frame = el?.closest<HTMLElement>(".frame-card");
    const r = frame?.getBoundingClientRect();
    if (!el || !frame || !r?.height) return card;
    insets.set(id, (had = { key, top: ((el.getBoundingClientRect().top - r.top) / r.height) * frame.offsetHeight }));
  }
  const top = had.top * card.s;
  const h = card.h - top;
  const k = Math.min(card.w / g.w, h / g.h);
  return { x: card.x + (card.w - g.w * k) / 2, y: card.y + top + (h - g.h * k) / 2, w: g.w * k, h: g.h * k };
}
const kept = new Map<string, { key: string; at: number; a: City; b: City; route: WireRoute | null; k: number }>();
/** its drawing, told how many pixels of the grid a metre of its cities is (city.css, --way-k) */
function sized(g: SVGGElement | undefined, k: number) {
  const says = k.toFixed(3);
  if (!g || g.dataset.metre === says) return;
  g.dataset.metre = says;
  g.style.setProperty("--way-k", says);
}
/** the way itself, or null while something stands between the two (it then takes the wire's route) */
export function wayRoute(l: LinkDoc, way: CityWay, g?: SVGGElement): WireRoute | null {
  const st = getState();
  const [pa, pb] = [st.panels[l.from.panel], st.panels[l.to.panel]];
  const [ca, cb] = [cityNowOn(l.from.panel), cityNowOn(l.to.panel)];
  const ra = pa && objectWorldRect(pa);
  const rb = pb && objectWorldRect(pb);
  if (!ra || !rb || !ca || !cb) return null;
  const key = [way, ra.x, ra.y, ra.w, ra.h, rb.x, rb.y, rb.w, rb.h].map((n) => (typeof n === "number" ? n.toFixed(1) : n)).join();
  const now = performance.now();
  const had = kept.get(l.id);
  // what stands between is looked at again a couple of times a second; the two ends at every frame
  if (had && had.key === key && had.a === ca && had.b === cb && now - had.at < 500) {
    sized(g, had.k);
    return had.route;
  }
  const [ba, bb] = [plateBox(pa.id, ra, ca), plateBox(pb.id, rb, cb)];
  // between two towns it is what they have: a road with its sidewalks, or a path where one of them has no road
  const towns = Boolean(ca.head.work && cb.head.work);
  const roads = [ca, cb].every((c) => c.streets.some((s) => s.kind === "road"));
  // a road is as wide as the narrower end of it: 30 m of a city's ground, or a lane of a town's
  const k = Math.min(...[[ba, ca] as const, [bb, cb] as const].map(([box, c]) => (c.head.work && !towns ? ((box.w / shown(c).w) * 2.7) / 30 : box.w / shown(c).w)));
  sized(g, k);
  const route = lay(way, ba, bb, ca, cb, () =>
    [st.panels, st.notes, st.tables, st.media, st.maps].flatMap((m) => Object.values(m)).flatMap((o) => (o.id === pa.id || o.id === pb.id ? [] : (objectWorldRect(o) ?? []))),
  );
  // kept off its classes, which are React's to write again
  if (g) g.dataset.on = [towns && "town", towns && way === "highway" && !roads && "lane", route?.ground && "ground"].filter(Boolean).join(" ");
  // what its train has before it: out of the one, over the ground between, into the other
  const [sa, sb] = railSides(ba, bb);
  const [ra2, rb2] = [towns && way === "rail" && route ? railOf(ca, sa) : null, towns && way === "rail" && route ? railOf(cb, sb) : null];
  const between = route ? route.pts.reduce((s, p, i, all) => (i ? s + Math.hypot(p.x - all[i - 1].x, (p.y - all[i - 1].y) / SLANT) : 0), 0) / k : 0;
  setRun(l.id, ra2 && rb2 ? { run: { a: ra2.length, between: Math.round(between), b: rb2.length }, from: ca.id, to: cb.id, sides: [sa, sb] } : null);
  kept.set(l.id, { key, at: now, a: ca, b: cb, route, k });
  return route;
}

/** what a way is drawn of, the lowest first; between two towns all of it (city.css) */
const PAVED: Record<CityWay, readonly string[]> = { highway: ["edge", "walk", "kerb", "bed", "line"], rail: ["edge", "bed", "line", "between", "sleepers"], air: ["edge", "bed", "line"] };
export function WayArt({ way }: { way: CityWay }) {
  return (
    <>
      {PAVED[way].map((is) => (
        <path key={is} className={`way-${is}`} data-route="ground" />
      ))}
      {Array.from({ length: TRAFFIC[way].n }, (_, i) => (
        <g key={i} className="way-goes" data-goes={i} visibility="hidden">
          {way !== "air" && ["shade", "side", "glass", "top", "cabin", "roof"].map((is) => <path key={is} className={`box-${is}${i % 3 === 0 ? " is-dark" : ""}`} />)}
          {way === "highway" ? (
            <>
              <rect className={i % 3 === 0 ? "is-dark" : ""} x={-5} y={-2.4} width={10} height={4.8} rx={1.2} />
              <circle className="is-head" cx={5} r={1.7} />
              <circle className="is-tail" cx={-5} r={1.4} />
            </>
          ) : way === "rail" ? (
            <rect className="is-train" x={-12.5} y={-4} width={25} height={8} rx={i === 0 ? 3.5 : 1.2} />
          ) : (
            <path className="is-plane" transform="scale(0.72)" d="M26 0C26 -2 23 -3 18 -3L6 -3L-8 -25L-13 -25L-5 -3L-17 -2.6L-23 -10L-26 -10L-23 0L-26 10L-23 10L-17 2.6L-5 3L-13 25L-8 25L6 3L18 3C23 3 26 2 26 0Z" />
          )}
        </g>
      ))}
    </>
  );
}

const on = (g: SVGGElement, what: "town" | "lane" | "ground") => (g.dataset.on ?? "").split(" ").includes(what);
const wrap = (t: number, n: number) => ((t % n) + n) % n;
const RISE = Math.sqrt(1 - SLANT * SLANT);
/** a block as a town's own view shows it, standing at nought and heading along (u, v) of the ground: the sides one sees, and its top */
function box(u: number, v: number, o: { long: number; wide: number; from: number; high: number; back?: number }) {
  const [a, b] = [o.long / 2, o.wide / 2];
  const at = (x: number, y: number, z: number) => {
    const p = x + (o.back ?? 0);
    return `${(u * p - v * y).toFixed(2)} ${((v * p + u * y) * SLANT - z * RISE).toFixed(2)}`;
  };
  const face = (l: Array<[number, number, number]>) => `M${l.map((p) => at(...p)).join("L")}Z`;
  const [lo, hi] = [o.from, o.from + o.high];
  // the long side and the end that look south
  const s = u >= 0 ? b : -b;
  const e = v >= 0 ? a : -a;
  return {
    side: face([[-a, s, lo], [a, s, lo], [a, s, hi], [-a, s, hi]]) + face([[e, -b, lo], [e, b, lo], [e, b, hi], [e, -b, hi]]),
    top: face([[-a, -b, hi], [a, -b, hi], [a, b, hi], [-a, b, hi]]),
    band: (z0: number, z1: number, in_: number) => face([[-a + in_, s, z0], [a - in_, s, z0], [a - in_, s, z1], [-a + in_, s, z1]]),
    shade: `M${[[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, y]) => at(x, y, 0)).join("L")}Z`,
  };
}
const drawings = new Map<string, Record<string, string>>();
/** a car or a train's coach as it is seen heading that way, in metres; a few hundred headings, each drawn once */
function drawing(way: CityWay, u: number, v: number): Record<string, string> {
  const n = Math.round((Math.atan2(v, u) / Math.PI) * 90);
  const key = `${way}${n}`;
  let had = drawings.get(key);
  if (!had) {
    const a = (n / 90) * Math.PI;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    if (way === "rail") {
      const b = box(c, s, { long: TRAIN.long - 0.4, wide: TRAIN.wide, from: 0.5, high: TRAIN.high - 0.5 });
      had = { shade: b.shade, side: b.side, glass: b.band(1.6, 2.7, 0.5), top: b.top, cabin: "", roof: "" };
    } else {
      const b = box(c, s, { long: CAR.long, wide: CAR.wide, from: 0.22, high: 0.55 });
      const cab = box(c, s, { long: 2.1, wide: 1.45, from: 0.77, high: 0.6, back: -0.3 });
      had = { shade: b.shade, side: b.side, glass: "", top: b.top, cabin: cab.side, roof: cab.top };
    }
    drawings.set(key, had);
  }
  return had;
}
/** what runs between two towns, at their own size and seen as they are */
function moveTown(g: SVGGElement, way: "highway" | "rail", line: SVGPathElement, len: number, t: number) {
  const m = Number(g.dataset.metre) || 8;
  const lane = on(g, "lane");
  const run = way === "rail" ? runOf(g.dataset.link ?? "") : undefined;
  const train = run && trainAt(g.dataset.link ?? "", run.run, t);
  const cars = train && coaches(train.s);
  const gap = 46 * m;
  g.querySelectorAll<SVGGElement>("[data-goes]").forEach((el, i) => {
    let s: number | null = null;
    let back = false;
    if (way === "rail") {
      const at = cars?.[i];
      if (at && run) s = ((at.s - run.run.a) / (run.run.between || 1)) * len;
    } else if (!lane && i * gap < len * 1.6 && i < 10) {
      back = i % 2 === 1;
      s = wrap(i * gap * 1.37 + t * m * 9 * (0.92 + (i % 5) * 0.04), len);
      if (back) s = len - s;
    }
    if (s === null || s < 0 || s > len) return el.setAttribute("visibility", "hidden");
    const p = line.getPointAtLength(s);
    const [o, q] = [line.getPointAtLength(Math.max(0, s - 2)), line.getPointAtLength(Math.min(len, s + 2))];
    // its line is the ground's own, drawn squashed; with something in the way it took a wire's route instead
    const flat = on(g, "ground") ? SLANT : 1;
    const [x, y] = [q.x - o.x, q.y - o.y];
    const l = Math.hypot(x, y) || 1;
    const k = back ? -1 : 1;
    const [u, v] = [(x / l) * k, (y / l) * k];
    const off = way === "highway" ? 1.35 * m : 0;
    const is = drawing(way, u, v);
    if (el.dataset.is !== is.top) {
      el.dataset.is = is.top;
      for (const [part, d] of Object.entries(is)) el.querySelector(`.box-${part}`)?.setAttribute("d", d);
    }
    el.setAttribute("visibility", "visible");
    // on the right hand of the way it goes
    el.setAttribute("transform", `translate(${p.x - v * off} ${(p.y + u * off) * flat}) scale(${m})`);
  });
}
/** put everything that runs on this way where it is now */
export function moveTraffic(g: SVGGElement, t: number) {
  const way = g.dataset.cityWay as CityWay | undefined;
  const line = g.querySelector<SVGPathElement>(".way-bed");
  if (!way || !line?.getAttribute("d") || g.style.display === "none") return;
  const len = line.getTotalLength();
  if (!len) return;
  if (way !== "air" && on(g, "town")) return moveTown(g, way, line, len, Date.now() / 1000);
  const k = way === "air" ? 1 : 1.5 * (Number(g.dataset.metre) || 0.5);
  const [gap, speed] = [TRAFFIC[way].gap * k, TRAFFIC[way].speed * k];
  g.querySelectorAll<SVGGElement>("[data-goes]").forEach((el, i) => {
    let s: number;
    let back = false;
    if (way === "highway") {
      back = i % 2 === 1;
      if (i * gap > len * 2) return el.setAttribute("visibility", "hidden");
      s = wrap(i * gap * 1.37 + t * speed * (0.8 + (i % 5) * 0.09), len);
      if (back) s = len - s;
    } else {
      // out, a wait at the far end, and back again
      const run = len + gap * TRAFFIC[way].n;
      const leg = run / speed;
      const u = wrap(t, leg * 2 + 8);
      back = u > leg;
      const head = back ? run - Math.max(0, u - leg - 4) * speed : u * speed;
      s = head - i * gap;
    }
    if (s < 0 || s > len) return el.setAttribute("visibility", "hidden");
    const p = line.getPointAtLength(s);
    const q = line.getPointAtLength(Math.min(len, s + 2));
    const o = s + 2 > len ? line.getPointAtLength(s - 2) : p;
    const a = Math.atan2(q.y - o.y, q.x - o.x);
    const lane = way === "highway" ? (back ? -5 : 5) * k : 0;
    el.setAttribute("visibility", "visible");
    el.setAttribute("transform", `translate(${p.x - Math.sin(a) * lane} ${p.y + Math.cos(a) * lane}) rotate(${(a * 180) / Math.PI + (back ? 180 : 0)})${k === 1 ? "" : ` scale(${k})`}`);
  });
}

/** which links are ways, and of what kind, as "link:way" pairs: an ends' station or airfield may change a way */
export function useWayKinds(links: readonly LinkDoc[]): Map<string, CityWay> {
  const board = useActiveBoard();
  const sig = useSyncExternalStore(
    (fn) => {
      const m = board ? boardMaps(board.doc).cities : null;
      m?.observe(fn);
      return () => m?.unobserve(fn);
    },
    () => {
      const p = getState().panels;
      return links
        .filter((l) => p[l.from.panel]?.panel === "city" && p[l.to.panel]?.panel === "city")
        .map((l) => `${l.id}=${wayOn(l).way}`)
        .join();
    },
  );
  return new Map(sig ? sig.split(",").map((x) => x.split("=") as [string, CityWay]) : []);
}

/** what a way carries, on it: who sends what */
export function wayWords(l: LinkDoc): string {
  const p = getState().panels;
  const w = wayOn(l);
  const says = [w.there.length ? `${p[l.from.panel]?.name} sends ${w.there.join(", ")}` : "", w.back.length ? `${p[l.to.panel]?.name} sends ${w.back.join(", ")}` : ""].filter(Boolean);
  return says.length ? says.join(" · ") : CITY_WAY_WORDS[w.way];
}
export const WayChip = ({ link, ref }: { link: LinkDoc; ref: (el: HTMLDivElement | null) => void }) => (
  <div ref={ref} className="flow-chip is-way" data-link={link.id}>
    <span>{wayWords(link)}</span>
  </div>
);

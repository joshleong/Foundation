/**
 * A way between two cities: a plain road and the driverless pods on it, a railway with its train, a flight as an arc over whatever
 * lies between. It leaves each city where that city's own road or line runs off its ground, or from its airfield, so
 * the two plates join up, and where two ways cross one goes over the other (routes.ts layAll). Between two towns it is
 * drawn as solid as they are (town/WayPlates.tsx): what is here is its line, for the pointer and until that picture is there. Move a city and its roads follow. A way is as wide as the roads it joins, at the size its cities stand on the grid.
 */
import { useSyncExternalStore } from "react";
import { boardMaps, CITY_WAY_WORDS, deepOf, ROAD, spursOf, type City, type CityWay, type LinkDoc } from "@foundation/protocol";
import { useActiveBoard } from "../shell/Presence";
import { getState, objectWorldRect } from "../state/store";
import { cityNowOn, wayOn } from "./cities";
import { INNER, layAll, lengthOn, shown, type Box, type Laid, type Way } from "./routes";
import { netsOf } from "./town/between";
import { setNets } from "./town/nets";
import { barrier, barriersOf, onlyRuns, railOf, reachOf, setHolds, setRun } from "./town/traffic";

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
/** its drawing, told how many pixels of the grid a metre of its cities is (city.css, --way-k) */
function sized(g: SVGGElement, k: number) {
  const says = k.toFixed(3);
  if (g.dataset.metre === says) return;
  g.dataset.metre = says;
  g.style.setProperty("--way-k", says);
}
const kept: { key: string; stood: string; at: number; cities: unknown[]; all: Map<string, Laid> } = { key: "", stood: "", at: 0, cities: [], all: new Map() };
/** what a way was last drawn as: its bridges and what it goes under are written once a change */
const drawnAs = new WeakMap<SVGGElement, Laid>();
/** every way on the grid as it runs now; one that is not here has its two ends on one another, and takes the wire's route */
export function wayRoutes(links: readonly LinkDoc[], kinds: ReadonlyMap<string, CityWay>, drawings: ReadonlyMap<string, SVGGElement>): Map<string, Laid> {
  const st = getState();
  const ends = links.flatMap((l) => {
    const way = kinds.get(l.id);
    const [pa, pb] = [st.panels[l.from.panel], st.panels[l.to.panel]];
    const [ca, cb] = [cityNowOn(l.from.panel), cityNowOn(l.to.panel)];
    const [ra, rb] = [pa && objectWorldRect(pa), pb && objectWorldRect(pb)];
    return way && ra && rb && ca && cb ? [{ id: l.id, way, ra, rb, ca, cb }] : [];
  });
  const key = ends.map((e) => [e.id, e.way, ...[e.ra, e.rb].flatMap((r) => [r.x, r.y, r.w, r.h].map((n) => n.toFixed(1)))].join()).join(";");
  const cities = ends.flatMap((e) => [e.ca, e.cb]);
  const now = performance.now();
  // what else stands on the grid is looked at again a couple of times a second; the towns at every frame
  const same = kept.key === key && cities.length === kept.cities.length && cities.every((c, i) => c === kept.cities[i]);
  if (same && now - kept.at < 500) return kept.all;
  const ways: Way[] = ends.map((e) => ({ id: e.id, way: e.way, ca: e.ca, cb: e.cb, a: plateBox(e.ca.id, e.ra, e.ca), b: plateBox(e.cb.id, e.rb, e.cb) }));
  const mine = new Set(ways.flatMap((w) => [w.ca.id, w.cb.id]));
  const cards = [st.panels, st.notes, st.tables, st.media, st.maps].flatMap((m) => Object.values(m)).flatMap((o) => (mine.has(o.id) ? [] : (objectWorldRect(o) ?? [])));
  const said = (r: Box) => [r.x, r.y, r.w, r.h].map(Math.round).join();
  const stood = [...ways.flatMap((w) => [w.a, w.b]), ...cards].map(said).join(";");
  const dressed = ways.every((w) => {
    const g = drawings.get(w.id);
    return !g || drawnAs.get(g) === kept.all.get(w.id);
  });
  if (same && dressed && stood === kept.stood) {
    kept.at = now;
    return kept.all;
  }
  const all = layAll(ways, cards);
  const running = new Set<string>();
  for (const w of ways) {
    const g = drawings.get(w.id);
    const laid = all.get(w.id);
    const towns = Boolean(w.ca.head.work && w.cb.head.work);
    // a way is as wide as the narrower end of it: 30 m of a city's ground, or a town's road
    const k = Math.min(...[[w.a, w.ca] as const, [w.b, w.cb] as const].map(([box, c]) => (c.head.work && !towns ? ((box.w / shown(c).w) * ROAD.drive) / 30 : box.w / shown(c).w)));
    const roads = [w.ca, w.cb].map((c) => spursOf(c.streets, deepOf(c)));
    if (g) {
      sized(g, k);
      // kept off its classes, which are React's to write again
      g.dataset.on = [towns && "town", towns && w.way === "highway" && roads.some((r) => !r.length) && "lane", laid?.route.ground && "ground"].filter(Boolean).join(" ");
      if (laid) dress(g, laid);
    }
    if (!towns || !laid?.by || w.way === "air") continue;
    // what runs on it has all of this before it: out of the one, over the ground between, into the other
    const between = Math.round(lengthOn(laid.route.pts) / k);
    if (w.way === "rail") {
      const [ra, rb] = [railOf(w.ca, laid.by[0] as "e" | "w"), railOf(w.cb, laid.by[1] as "e" | "w")];
      if (!ra || !rb) continue;
      setRun(w.id, { way: "rail", run: { a: ra.length - INNER, between, b: rb.length - INNER }, from: w.ca.id, to: w.cb.id, by: laid.by });
    } else {
      const [sa, sb] = [roads[0].find((r) => r.key === laid.by![0]), roads[1].find((r) => r.key === laid.by![1])];
      if (!sa || !sb) continue;
      const run = { a: reachOf(sa, INNER), between, b: reachOf(sb, INNER) };
      setRun(w.id, { way: "highway", run, from: w.ca.id, to: w.cb.id, by: laid.by });
      // the barriers it meets, as far along as they stand
      const far = run.a + run.between + run.b;
      setHolds(w.id, [
        ...barriersOf(w.ca).filter((b) => b.key === sa.key).map((b) => ({ s: run.a + INNER - b.s, shut: b.shut })),
        ...barriersOf(w.cb).filter((b) => b.key === sb.key).map((b) => ({ s: far - (run.b + INNER - b.s), shut: b.shut })),
        ...laid.level.map((x) => ({ s: run.a + x.s / k, shut: barrier({ key: w.id, s: 0, p: [0, 0], a: 0 }, x.near).shut })),
      ]);
    }
    running.add(w.id);
  }
  onlyRuns(running);
  setNets(netsOf(ways, all, cards));
  Object.assign(kept, { key, stood, at: now, cities, all });
  return all;
}
/** cut out of a way what it goes under */
function dress(g: SVGGElement, laid: Laid) {
  if (drawnAs.get(g) === laid) return;
  drawnAs.set(g, laid);
  const hole = g.querySelector<SVGPathElement>(".way-hole path");
  const id = hole?.parentElement?.id;
  if (!hole || !id) return;
  const far = 1e6;
  hole.setAttribute("d", laid.cut.length ? `M${-far} ${-far}H${far}V${far}H${-far}Z${laid.cut.map((r) => `M${r.x} ${r.y}h${r.w}v${r.h}h${-r.w}z`).join("")}` : "");
  for (const el of g.querySelectorAll(".way-art, .pipe-hit")) laid.cut.length ? el.setAttribute("clip-path", `url(#${id})`) : el.removeAttribute("clip-path");
}

/** what a way is drawn of, the lowest first; between two towns all of it (city.css) */
const PAVED: Record<CityWay, readonly string[]> = { highway: ["edge", "bed"], rail: ["edge", "bed", "line", "between"], air: ["edge", "bed", "line"] };
export function WayArt({ way, id }: { way: CityWay; id: string }) {
  return (
    <>
      <clipPath className="way-hole" id={`way-hole-${id.replace(/[^\w-]/g, "_")}`}>
        <path clipRule="evenodd" />
      </clipPath>
      <g className="way-art">
      <g className="way-paved">
        {PAVED[way].map((is) => (
          <path key={is} className={`way-${is}`} data-route="ground" />
        ))}
      </g>
      {Array.from({ length: TRAFFIC[way].n }, (_, i) => (
        <g key={i} className="way-goes" data-goes={i} visibility="hidden">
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
      </g>
    </>
  );
}

const wrap = (t: number, n: number) => ((t % n) + n) % n;
/** put everything that runs on this way where it is now */
export function moveTraffic(g: SVGGElement, t: number) {
  const way = g.dataset.cityWay as CityWay | undefined;
  const line = g.querySelector<SVGPathElement>(".way-bed");
  if (!way || !line?.getAttribute("d") || g.style.display === "none" || (way !== "air" && g.dataset.on?.includes("town"))) return;
  const len = line.getTotalLength();
  if (!len) return;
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

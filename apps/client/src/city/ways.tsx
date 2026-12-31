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
import { lay, shown, type Box } from "./routes";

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
  // a road is as wide as the narrower end of it: 30 m of a city's ground, or a lane of a town's
  const k = Math.min(...[[ba, ca] as const, [bb, cb] as const].map(([box, c]) => (c.head.work ? ((box.w / shown(c).w) * 2.7) / 30 : box.w / shown(c).w)));
  sized(g, k);
  g?.classList.toggle("is-lane", Boolean(ca.head.work && cb.head.work));
  const route = lay(way, ba, bb, ca, cb, () =>
    [st.panels, st.notes, st.tables, st.media, st.maps].flatMap((m) => Object.values(m)).flatMap((o) => (o.id === pa.id || o.id === pb.id ? [] : (objectWorldRect(o) ?? []))),
  );
  kept.set(l.id, { key, at: now, a: ca, b: cb, route, k });
  return route;
}

export function WayArt({ way }: { way: CityWay }) {
  return (
    <>
      <path className="way-edge" data-route />
      <path className="way-bed" data-route />
      <path className="way-line" data-route />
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
    </>
  );
}

const wrap = (t: number, n: number) => ((t % n) + n) % n;
/** put everything that runs on this way where it is now */
export function moveTraffic(g: SVGGElement, t: number) {
  const way = g.dataset.cityWay as CityWay | undefined;
  const line = g.querySelector<SVGPathElement>(".way-bed");
  if (!way || !line?.getAttribute("d") || g.style.display === "none") return;
  const len = line.getTotalLength();
  if (!len) return;
  const k = way === "air" ? 1 : 1.5 * (Number(g.dataset.metre) || 0.5);
  // a path between two towns carries barrows, fewer of them and at a walk
  const slow = g.classList.contains("is-lane") ? 0.45 : 1;
  const [gap, speed] = [(TRAFFIC[way].gap * k) / slow, TRAFFIC[way].speed * k * slow];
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

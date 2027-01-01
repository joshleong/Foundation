/**
 * The ways between towns on the grid (between.ts): one picture for all of them, put together from tiles as a town's is,
 * and what runs on them over it. It lies over the sections and their cards, faint until one is pointed at, and fainter
 * where a card is under it; at a town's edge it is as strong as the road it goes on from. What runs is never faint.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { onCityClock, stillMotion } from "../life";
import { decksOf, layNet, rollingOn, type WayNet } from "./between";
import { readTownLook } from "./look";
import { netsNow, onNets, setDrawn } from "./nets";
import { paintLife } from "./people";
import { Sheet } from "./sheet";
import { askFor, figuresOf, forget, type Light } from "./shot";
import { cutOf, type Part } from "./tiles";
import { seesWheels, roomLight, townNow } from "./TownPlate";
import { sightOf, SLANT } from "./view";

/** how strong a way is at rest, and where a card is under it */
const REST = 0.5;
const OVER_CARD = 0.3;
/** over how many metres from a town's edge it grows faint */
const FADES = 26;
const LIT_MS = 170;
/** how much of its picture's pixels say how strong it is there */
const COARSE = 6;

function strengths(net: WayNet, lit: ReadonlyMap<string, number>, w: number, h: number, whole: { x0: number; y0: number; w: number; h: number }): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w / COARSE);
  c.height = Math.ceil(h / COARSE);
  const m = c.getContext("2d")!;
  const k = whole.w / net.frame.w / COARSE;
  m.setTransform(k, 0, 0, k, whole.x0 / COARSE, whole.y0 / COARSE);
  m.globalAlpha = REST;
  m.fillRect(0, 0, net.frame.w, net.frame.h);
  for (const r of net.cards) {
    m.clearRect(r.x, r.y, r.w, r.h);
    m.globalAlpha = OVER_CARD;
    m.fillRect(r.x, r.y, r.w, r.h);
  }
  m.globalAlpha = 1;
  for (const g of net.ways) {
    for (const [x, y] of [g.line[0], g.line[g.line.length - 1]]) {
      const f = m.createRadialGradient(x, y * SLANT, 5, x, y * SLANT, FADES);
      f.addColorStop(0, "black");
      f.addColorStop(1, "transparent");
      m.fillStyle = f;
      m.fillRect(x - FADES, y * SLANT - FADES, 2 * FADES, 2 * FADES);
    }
    const on = lit.get(g.id);
    if (!on) continue;
    m.globalAlpha = on;
    m.lineWidth = 11;
    m.lineJoin = "round";
    m.beginPath();
    // a little up the picture: its lamps and its bridges stand that way
    g.line.forEach(([x, y], i) => (i ? m.lineTo(x, y * SLANT - 2) : m.moveTo(x, y * SLANT - 2)));
    m.stroke();
    m.globalAlpha = 1;
  }
  return c;
}

function NetPlate({ net, lit }: { net: WayNet; lit: string }) {
  const host = useRef<HTMLDivElement>(null);
  const day = useRef<HTMLCanvasElement>(null);
  const night = useRef<HTMLCanvasElement>(null);
  const sky = useRef<HTMLCanvasElement>(null);
  const [light, setLight] = useState<Light>("day");
  const sheet = useRef<Sheet | null>(null);
  const now = useRef(net);
  now.current = net;
  const strong = useRef(new Map<string, number>());
  const paint = useRef(() => {});
  const id = `ways/${net.sig}`;
  // one of these lives as long as its picture is right: another signature is another plate
  const made = useMemo(() => {
    const cut = cutOf(net.frame, 1_400_000);
    const pts = net.ways.flatMap((w) => w.line.map(([x, y]) => [x / net.frame.w, (y * SLANT) / net.frame.h] as const));
    const [mx, my] = [8 / net.frame.w, 8 / net.frame.h];
    return {
      cut,
      model: layNet(net),
      sight: sightOf(net.frame),
      on: net.ways.map((g) => ({ rolling: rollingOn(g), decks: decksOf(g) })),
      holds: (p: Part) => pts.some(([x, y]) => x > p.x0 - mx && x < p.x1 + mx && y > p.y0 - my && y < p.y1 + my),
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = host.current!;
    const see = () => setLight(roomLight(el));
    see();
    const theme = new MutationObserver(see);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
    const s = (sheet.current = new Sheet({
      id,
      cut: made.cut,
      holds: made.holds,
      after(ctx, whole) {
        const { width: w, height: h } = ctx.canvas;
        ctx.globalCompositeOperation = "destination-in";
        ctx.drawImage(strengths(now.current, strong.current, w, h, whole), 0, 0, Math.ceil(w / COARSE) * COARSE, Math.ceil(h / COARSE) * COARSE);
        ctx.globalCompositeOperation = "source-over";
      },
    }, el, { day: day.current!, night: night.current! }, () => paint.current()));
    const ways = net.ways.map((w) => w.id);
    return () => {
      theme.disconnect();
      s.close();
      sheet.current = null;
      setDrawn(ways, false);
      forget(id);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const s = sheet.current!;
    s.set(light, net.sig);
    return askFor({
      id,
      cut: made.cut,
      bends: net.ways.some((w) => w.way === "rail"),
      model: made.model,
      sig: net.sig,
      look: readTownLook,
      wants: () => s.wants(),
      seen: () => s.seen(),
      onTile() {
        s.fresh();
        if (s.shown) setDrawn(net.ways.map((w) => w.id), true);
      },
      onFail: () => {},
    });
  }, [light]); // eslint-disable-line react-hooks/exhaustive-deps

  // what is under it has moved
  const cards = net.cards.map((c) => [c.x, c.y, c.w, c.h].map((v) => v.toFixed(1)).join()).join(";");
  useEffect(() => sheet.current?.fresh(), [cards]);
  // the one pointed at comes up to its full strength, and goes back
  useEffect(() => {
    const to = new Set(lit.split(","));
    let raf = 0;
    let was = performance.now();
    const step = (t: number) => {
      const by = stillMotion() ? 1 : Math.max(0, t - was) / LIT_MS;
      was = t;
      let more = false;
      for (const { id: w } of now.current.ways) {
        const had = strong.current.get(w) ?? 0;
        const next = Math.max(0, Math.min(1, had + (to.has(w) ? by : -by)));
        strong.current.set(w, next);
        if (next !== (to.has(w) ? 1 : 0)) more = true;
      }
      sheet.current?.fresh();
      if (more) raf = requestAnimationFrame(step);
    };
    if (now.current.ways.some(({ id: w }) => (strong.current.get(w) ?? 0) !== (to.has(w) ? 1 : 0))) raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [lit]);

  useEffect(() => {
    const c = sky.current!;
    const ctx = c.getContext("2d")!;
    const { sight } = made;
    const { frame } = net;
    const draw = () => {
      const s = sheet.current;
      const win = s?.window;
      const figures = figuresOf(light);
      if (!s?.shown || s.shown !== light || !win || !figures) return;
      const f = seesWheels(win.k) ? Math.min(1, 22 / win.k) : 0;
      const [w, h] = [Math.round(win.w * f), Math.round(win.h * f)];
      if (!f && !c.width) return;
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      if (!f) return;
      const p = win.part;
      Object.assign(c.style, { left: `${p.x0 * 100}%`, top: `${p.y0 * 100}%`, width: `${(p.x1 - p.x0) * 100}%`, height: `${(p.y1 - p.y0) * 100}%` });
      const [W, H] = [w / (p.x1 - p.x0), h / (p.y1 - p.y0)];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const css = getComputedStyle(c);
      const k = W / frame.w;
      const t = townNow();
      const lamp = light === "night" ? css.getPropertyValue("--town-night-lamp") : undefined;
      // the lowest first; each bridge hides what goes under it, and then has its own
      for (const g of made.on) {
        if (g.decks.length) {
          ctx.setTransform(k, 0, 0, k, -p.x0 * W, -p.y0 * H);
          ctx.globalCompositeOperation = "destination-out";
          ctx.beginPath();
          for (const d of g.decks) d.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.fill();
          ctx.globalCompositeOperation = "source-over";
        }
        ctx.setTransform(1, 0, 0, 1, -p.x0 * W, -p.y0 * H);
        paintLife(ctx, { w: W, h: H, k, sight, figures, ink: "", lamp }, [], g.rolling(t));
      }
    };
    paint.current = draw;
    if (!stillMotion()) return onCityClock(draw);
    const t = setInterval(draw, 1000);
    return () => clearInterval(t);
  }, [light]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={host} className="way-ground town-ground" data-way-ground style={{ left: net.at.x, top: net.at.y, width: net.frame.w * net.k, height: net.frame.h * net.k }}>
      <canvas ref={day} data-light="day" width={0} height={0} aria-hidden />
      <canvas ref={night} data-light="night" width={0} height={0} aria-hidden />
      <canvas ref={sky} className="town-sky" width={0} height={0} aria-hidden />
    </div>
  );
}

/** how long they lie still before they are drawn anew: a town that is dragged takes its ways along as plain lines */
const SETTLE_MS = 260;
/** `lit`: the ways pointed at or picked, by id with commas between */
export function WayPlates({ lit }: { lit: string }) {
  const [nets, setAll] = useState<readonly WayNet[]>([]);
  useEffect(() => {
    let wait = 0;
    let coming = "";
    let had = "";
    const hear = () => {
      const all = netsNow();
      const sig = all.map((n) => n.sig).join();
      if (sig === had) return setAll(all);
      if (had) setAll((had = "") || []);
      if (sig === coming) return;
      coming = sig;
      window.clearTimeout(wait);
      wait = window.setTimeout(() => {
        had = coming;
        setAll(netsNow());
      }, SETTLE_MS);
    };
    hear();
    const off = onNets(hear);
    return () => {
      off();
      window.clearTimeout(wait);
    };
  }, []);
  return nets.map((n) => <NetPlate key={n.sig} net={n} lit={lit} />);
}

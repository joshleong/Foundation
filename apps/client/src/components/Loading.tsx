/**
 * Something is on its way (DESIGN.md §5 Loading): the grid's own dots, forming. They come up from the middle, ripples
 * cross them, and each ripple leaves them standing in another shape (formingDots.ts), read from the words below: the
 * same thing always waits under the same dots. Opening a grid, they are the paper's own dots, where it has them. A press
 * sends a ripple from there. It shows only once a wait is long enough to notice, and never claims how far along it is.
 *
 * On the Beta line it is the words alone, as they were.
 */
import { useEffect, useMemo, useRef } from "react";
import { FLOWFORM } from "../backend/line";
import { DOT_PHASE, DOT_PITCH } from "../gl/background";
import { camera } from "../state/camera";
import { dotAt, figureOf, formed, ripple, TURN, type Figure } from "./formingDots";
import "./loading.css";

type Size = "small" | "medium" | "page";
/** dots from the middle to the figure's edge, and how far apart they stand */
const LATTICE: Record<Size, { reach: number; pitch: number }> = {
  small: { reach: 2, pitch: 4.5 },
  medium: { reach: 4, pitch: 8 },
  page: { reach: 6, pitch: DOT_PITCH },
};
/** the paper's own dot (gl/background.ts) */
const REST = 0.75;

/** the first dot and the distance between two, as the open grid's paper has them now; far out, every second dot, or fourth */
function paperDots() {
  let pitch = DOT_PITCH * camera.scale;
  while (pitch < DOT_PITCH * 0.7) pitch *= 2;
  return { pitch, x: camera.x + DOT_PHASE * camera.scale, y: camera.y + DOT_PHASE * camera.scale };
}

interface Press {
  x: number;
  y: number;
  at: number;
}

interface Ink {
  ink: string;
  tone: string;
}
/** the colours the style sheet gives the dots now: they change with day and night only */
function inkOf(canvas: HTMLCanvasElement): Ink {
  const style = getComputedStyle(canvas);
  return { ink: style.color, tone: style.outlineColor };
}

function paint(canvas: HTMLCanvasElement, figure: Figure, size: Size, paper: boolean, { ink, tone }: Ink, t: number, presses: Press[]) {
  const ctx = canvas.getContext("2d");
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!ctx || !w || !h) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const { reach } = LATTICE[size];
  const at = paper ? paperDots() : { pitch: LATTICE[size].pitch, x: w / 2, y: h / 2 };
  const { pitch } = at;
  // the dot nearest the middle is the figure's middle
  const mx = at.x + Math.round((w / 2 - at.x) / pitch) * pitch;
  const my = at.y + Math.round((h / 2 - at.y) / pitch) * pitch;
  const cols = size === "page" ? Math.ceil(w / 2 / pitch) + 1 : reach;
  const rows = size === "page" ? Math.ceil(h / 2 / pitch) + 1 : reach;
  const full = Math.min(pitch * 0.4, 6);
  const least = Math.min(REST, full * 0.45);
  // the dot each ripple starts from is lit for as long as it travels
  const turn = Math.max(0, Math.floor(t / TURN));
  const from = figure.from[turn % figure.from.length];
  const lit = `${Math.round(from[0] * reach)},${Math.round(from[1] * reach)}`;
  const glow = Math.max(0, 1 - (t - turn * TURN) / 1.1);
  for (let j = -rows; j <= rows; j++) {
    for (let i = -cols; i <= cols; i++) {
      const x = i / reach;
      const y = j / reach;
      const there = formed(Math.hypot(x, y), t);
      if (there <= 0) continue;
      let v = dotAt(figure, x, y, 1 / reach, t);
      for (const p of presses) v = Math.max(v, ripple(Math.hypot(x - (p.x - mx) / pitch / reach, y - (p.y - my) / pitch / reach), t - p.at));
      const isLit = glow > 0 && `${i},${j}` === lit;
      if (isLit) v = Math.max(v, glow);
      ctx.globalAlpha = there * (0.4 + 0.6 * v);
      ctx.fillStyle = isLit ? tone : ink;
      ctx.beginPath();
      ctx.arc(mx + i * pitch, my + j * pitch, there * (least + (full - least) * v), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function Loading({ children, size = "medium", paper = false }: { children: string; size?: Size; /** it stands over the open grid's paper, on its dots */ paper?: boolean }) {
  const figure = useMemo(() => figureOf(children), [children]);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    // standing still, it is the first shape, whole; drawn again now and then for day, night and a new size
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const still = () => paint(el, figure, size, paper, inkOf(el), TURN * 0.999, []);
      still();
      const again = setInterval(still, 1000);
      return () => clearInterval(again);
    }
    const start = performance.now();
    const now = () => (performance.now() - start) / 1000;
    let presses: Press[] = [];
    let raf = 0;
    let ink = inkOf(el);
    let read = 0;
    const draw = () => {
      const t = now();
      if (t - read > 0.5) [ink, read] = [inkOf(el), t];
      presses = presses.filter((p) => t - p.at < 2);
      paint(el, figure, size, paper, ink, t, presses);
      raf = requestAnimationFrame(draw);
    };
    // scrolled out of sight it costs nothing
    const seen = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (e.isIntersecting) draw();
    });
    seen.observe(el);
    const press = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const [x, y] = [e.clientX - r.left, e.clientY - r.top];
      if (x >= 0 && y >= 0 && x <= r.width && y <= r.height) presses = [...presses.slice(-3), { x, y, at: now() }];
    };
    window.addEventListener("pointerdown", press, { passive: true });
    return () => {
      seen.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("pointerdown", press);
    };
  }, [figure, size, paper]);
  if (FLOWFORM) return <>{children}</>;
  return (
    <span className={`loading is-${size}`} role="status">
      <canvas ref={canvas} aria-hidden />
      <span className="loading-words">{children}</span>
    </span>
  );
}

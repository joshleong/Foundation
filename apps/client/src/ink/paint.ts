import { inkLook, readsAs, stroke, type InkLook } from "./look";
import type { InkMarks } from "./marks";

/** a stroke's strength against the letters it stands for: about how much of a line its letters cover, so a card
 *  is as dark in strokes as it was in words */
const COVER = 0.3;

/** draws marks at `scale` device px to one of the card's own, from (dx, dy) device px in; `device` is a CSS px in device
 *  px. `shown` is the scale they are seen at, when the browser draws the canvas smaller than it was painted */
export function paintMarks(ctx: CanvasRenderingContext2D, m: InkMarks, scale: number, device: number, dx = 0, dy = 0, shown = scale) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(scale, 0, 0, scale, dx, dy);
  ctx.globalAlpha = 1;
  let fill = "";
  const use = (c: string) => {
    if (c !== fill) ctx.fillStyle = fill = c;
  };
  for (const b of m.boxes) {
    if (!b.fill) continue;
    use(b.fill);
    ctx.fillRect(b.x, b.y, b.w, b.h);
  }
  for (const b of m.boxes) for (const [x, y, w, h, c] of b.lines) {
    use(c);
    ctx.fillRect(x, y, w, h);
  }
  for (const p of m.pictures) {
    const { naturalWidth: nw, naturalHeight: nh } = p.img;
    const k = p.cover ? Math.max(p.w / nw, p.h / nh) : Math.min(p.w / nw, p.h / nh);
    const w = Math.min(p.w, nw * k);
    const h = Math.min(p.h, nh * k);
    ctx.drawImage(p.img, (nw - w / k) / 2, (nh - h / k) / 2, w / k, h / k, p.x + (p.w - w) / 2, p.y + (p.h - h) / 2, w, h);
  }
  const looks = new Map<number, InkLook>();
  let font = "";
  let spacing = "";
  ctx.textBaseline = "alphabetic";
  for (const r of m.runs) {
    let look = looks.get(r.size);
    if (!look) looks.set(r.size, (look = inkLook(readsAs((r.size * shown) / device, device))));
    use(r.color);
    if (look.words > 0.01) {
      if (r.font !== font) ctx.font = font = r.font;
      // (asked for afresh, the browser works the font out again for every run)
      if (r.spacing !== spacing && "letterSpacing" in ctx) ctx.letterSpacing = spacing = r.spacing;
      ctx.globalAlpha = look.words;
      ctx.fillText(r.text, r.x, r.mid + baseline(ctx, r.font));
    }
    if (look.strokes > 0.01) {
      const s = stroke(r.size * look.height, shown);
      // it comes up slower than the letters go: at the same strength halfway, it struck them through
      ctx.globalAlpha = look.strokes ** 2 * COVER * s.alpha;
      const y = r.mid - s.height / 2;
      if (look.gaps < 0.02) ctx.fillRect(r.x, y, r.w, s.height);
      else r.words.forEach(([from, to], i) => {
        const next = r.words[i + 1]?.[0];
        ctx.fillRect(r.x + from, y, (next === undefined ? to : to + (next - to) * (1 - look.gaps)) - from, s.height);
      });
    }
  }
  ctx.globalAlpha = 1;
}

/** from the middle of a line to where its letters stand: the font's own height, as the page centres it */
const bases = new Map<string, number>();
export const forgetFonts = () => bases.clear();
function baseline(ctx: CanvasRenderingContext2D, font: string): number {
  let b = bases.get(font);
  if (b === undefined) {
    const t = ctx.measureText("x");
    bases.set(font, (b = (t.fontBoundingBoxAscent - t.fontBoundingBoxDescent) / 2));
  }
  return b;
}

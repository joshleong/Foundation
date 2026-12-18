/**
 * Drawing a clip's marks. One painter, used for the marks on the editor's screen and for the
 * picture that is saved and dragged out, so what was drawn is what is kept.
 *
 * A mark's size follows the capture's: a line a comfortable weight on a small window grab would be
 * a hair on a 4K screen, so everything scales from the picture's long side.
 */
import type { Mark, MarkInk } from "./clip";

/** the inks, by the tokens that hold their colours (packages/ui/src/tokens.css): fixed, the same day and night */
export const INK_TOKEN: Record<MarkInk, string> = {
  red: "--axis-x",
  yellow: "--cad-yellow",
  green: "--axis-y",
  blue: "--axis-z",
  white: "--color-over-room",
  black: "--color-room-shade",
};

export type InkColours = Record<MarkInk, string>;

/** read the inks' colours from the page's tokens */
export function inkColours(el: Element = document.documentElement): InkColours {
  const css = getComputedStyle(el);
  return Object.fromEntries(Object.entries(INK_TOKEN).map(([ink, token]) => [ink, css.getPropertyValue(token).trim()])) as InkColours;
}

/** a mark's line weight and text size for a picture this big */
export function markScale(width: number, height: number): { line: number; text: number } {
  const long = Math.max(width, height, 1);
  const line = Math.max(3, Math.round(long / 220));
  return { line, text: Math.max(16, Math.round(long / 40)) };
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function drawMark(ctx: Ctx, mark: Mark, inks: InkColours, width: number, height: number) {
  const { line, text } = markScale(width, height);
  const colour = inks[mark.ink];
  const [a, b] = [mark.points[0], mark.points[mark.points.length - 1]];
  if (!a) return;
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = line;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (mark.tool === "pen") {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    // a press that didn't move is a dot
    if (mark.points.length === 1) ctx.lineTo(a[0] + 0.01, a[1]);
    for (const p of mark.points.slice(1)) ctx.lineTo(p[0], p[1]);
    ctx.stroke();
  } else if (mark.tool === "box") {
    ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  } else if (mark.tool === "arrow") {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1) return void ctx.restore();
    const head = Math.min(len * 0.5, line * 5);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    // the shaft stops inside the head, so the tip stays sharp
    ctx.lineTo(b[0] - Math.cos(ang) * head * 0.7, b[1] - Math.sin(ang) * head * 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(b[0], b[1]);
    ctx.lineTo(b[0] - Math.cos(ang - 0.45) * head, b[1] - Math.sin(ang - 0.45) * head);
    ctx.lineTo(b[0] - Math.cos(ang + 0.45) * head, b[1] - Math.sin(ang + 0.45) * head);
    ctx.closePath();
    ctx.fill();
  } else if (mark.tool === "text" && mark.text) {
    ctx.font = `600 ${text}px "Hanken Grotesk Variable", "Hanken Grotesk", system-ui, sans-serif`;
    ctx.textBaseline = "top";
    // an outline in the opposite ink, so words read on any picture
    ctx.lineWidth = Math.max(2, text / 7);
    ctx.strokeStyle = mark.ink === "black" ? inks.white : inks.black;
    mark.text.split("\n").forEach((row, i) => {
      ctx.strokeText(row, a[0], a[1] + i * text * 1.25);
      ctx.fillText(row, a[0], a[1] + i * text * 1.25);
    });
  }
  ctx.restore();
}

export function drawMarks(ctx: Ctx, marks: readonly Mark[], inks: InkColours, width: number, height: number) {
  for (const m of marks) drawMark(ctx, m, inks, width, height);
}

const toBlob = (canvas: HTMLCanvasElement, type = "image/png") =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The picture couldn't be made."))), type));

/** the capture with its marks drawn in: the picture that is saved and dragged out */
export async function flatten(original: Blob, marks: readonly Mark[], inks: InkColours): Promise<Blob> {
  const bitmap = await createImageBitmap(original);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  drawMarks(ctx, marks, inks, canvas.width, canvas.height);
  return toBlob(canvas);
}

/** part of a picture as a PNG: a pick cut out of a grabbed screen */
export async function crop(source: CanvasImageSource, x: number, y: number, w: number, h: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(source, x, y, w, h, 0, 0, w, h);
  return toBlob(canvas);
}

/** a small picture of a clip, for the board and for the drag's ghost */
export async function thumbnail(source: Blob | CanvasImageSource, max = 320): Promise<Blob> {
  const bitmap = source instanceof Blob ? await createImageBitmap(source) : source;
  const sw = "videoWidth" in bitmap ? bitmap.videoWidth : (bitmap as ImageBitmap).width;
  const sh = "videoHeight" in bitmap ? bitmap.videoHeight : (bitmap as ImageBitmap).height;
  const k = Math.min(1, max / Math.max(sw, sh, 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw * k));
  canvas.height = Math.max(1, Math.round(sh * k));
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  if (source instanceof Blob) (bitmap as ImageBitmap).close();
  return toBlob(canvas);
}

/** A drawing as an SVG of its own, its pictures inside it; and that SVG as a picture. */
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { strokesOf, vectorFiles, type VectorArt, type VectorNode } from "@foundation/protocol";
import upright from "../../../rune/fonts/HankenGrotesk-Latin.ttf?url";
import uprightExt from "../../../rune/fonts/HankenGrotesk-LatinExt.ttf?url";
import italic from "../../../rune/fonts/HankenGrotesk-Latin-Italic.ttf?url";
import italicExt from "../../../rune/fonts/HankenGrotesk-LatinExt-Italic.ttf?url";
import { fetchFile } from "../lib/api";
import { toast } from "../state/ui";
import { paintCanvas } from "./paint/layer";
import { paintName, PictureSource, VectorFace } from "./VectorFace";

const asData = (b: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result));
  r.onerror = () => no(r.error);
  r.readAsDataURL(b);
});

/** the app's own face, inside an SVG: a picture made of one has no page to take a font from */
let faces: Promise<string> | null = null;
const facesCss = () =>
  (faces ??= Promise.all([[upright, "normal", "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215"], [uprightExt, "normal", "U+0100-0130,U+0132-0151,U+0154-02BA,U+1E00-1E9F,U+1EF2-1EFF,U+20A0-20AB,U+20AD-20C0"], [italic, "italic", "U+0000-00FF,U+2000-206F,U+20AC"], [italicExt, "italic", "U+0100-02BA"]].map(async ([url, style, range]) => `@font-face{font-family:"Foundation Sans";font-style:${style};font-weight:100 900;unicode-range:${range};src:url(${await asData(new Blob([await (await fetch(url!)).arrayBuffer()], { type: "font/ttf" }))})}`)).then((l) => l.join("")));

// a card redrawn as its drawing changes reads each picture once
const read = new Map<string, Promise<string>>();
function picture(f: string): Promise<string> {
  let p = read.get(f);
  if (!p) {
    p = fetchFile(`/files/${f}`).then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      return asData(await res.blob());
    });
    p.catch(() => read.delete(f));
    if (read.size > 60) read.clear();
    read.set(f, p);
  }
  return p;
}

export interface SvgAsked {
  /** the app's face goes in with it, so it looks the same where nobody has the font */
  faces?: boolean;
}
export async function svgOf(nodes: readonly VectorNode[], art: VectorArt, asked: SvgAsked = {}): Promise<{ svg: string; missing: number }> {
  const held = new Map<string, string>();
  let missing = 0;
  await Promise.all(vectorFiles(nodes).map((f) => picture(f).then((data) => held.set(`/files/${f}`, data), () => missing++)));
  // one layer after another: each is a large canvas while it is made
  for (const n of nodes) if (n.type === "paint" && !n.hidden) await paintCanvas(n, strokesOf(nodes, n.id)).then((c) => void held.set(paintName(n.id), c.toDataURL("image/png")), () => void missing++);
  const own = asked.faces && nodes.some((n) => n.text);
  let svg = svgNow(nodes, art, held);
  if (own) svg = svg.replace(/'Hanken Grotesk', sans-serif/g, "'Foundation Sans', sans-serif").replace(/^(<svg[^>]*>)/, `$1<style>${await facesCss()}</style>`);
  return { svg, missing };
}
/** the same at once, with the pictures that are at hand */
export function svgNow(nodes: readonly VectorNode[], art: VectorArt, held: ReadonlyMap<string, string> = new Map()): string {
  const host = document.createElement("div");
  const root = createRoot(host);
  // a drawing in millimetres says so: it opens and prints at its own size
  const unit = art.mm ? "mm" : "";
  flushSync(() => root.render(<PictureSource.Provider value={held}><VectorFace nodes={nodes} art={art} width={`${art.w}${unit}`} height={`${art.h}${unit}`} /></PictureSource.Provider>));
  const svg = new XMLSerializer().serializeToString(host.querySelector("svg")!).replace(/var\(--font-sans, sans-serif\)/g, "'Hanken Grotesk', sans-serif");
  root.unmount();
  return svg;
}

/** an SVG drawn into a canvas `w` by `h` */
export async function canvasOf(svg: string, w: number, h: number, ground?: string): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((ok, no) => {
      img.onload = () => ok();
      img.onerror = () => no(new Error("the drawing couldn't be made a picture"));
      img.src = url;
    });
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const g = c.getContext("2d")!;
    if (ground) {
      g.fillStyle = ground;
      g.fillRect(0, 0, c.width, c.height);
    }
    g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** a drawing as a canvas, its longer side `most` pixels */
export async function artCanvas(nodes: readonly VectorNode[], art: VectorArt, most: number): Promise<HTMLCanvasElement> {
  const { svg } = await svgOf(nodes, art, { faces: true });
  const k = most / Math.max(art.w, art.h);
  return canvasOf(svg, art.w * k, art.h * k);
}

export const fileName = (name: string, ext: string) => `${name.replace(/[\\/:*?"<>|]/g, "-").trim() || "drawing"}.${ext}`;
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const missingWords = (n: number) => `${n} picture${n === 1 ? "" : "s"} couldn't be read and ${n === 1 ? "is" : "are"} not in the file`;

export async function saveSvg(name: string, nodes: readonly VectorNode[], art: VectorArt) {
  const { svg, missing } = await svgOf(nodes, art);
  download(new Blob([svg], { type: "image/svg+xml" }), fileName(name, "svg"));
  if (missing) toast(missingWords(missing), "warn");
}

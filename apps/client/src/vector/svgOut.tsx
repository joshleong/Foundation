/** A drawing as an SVG file of its own, its pictures inside it. */
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { vectorFiles, type VectorArt, type VectorNode } from "@foundation/protocol";
import { fetchFile } from "../lib/api";
import { toast } from "../state/ui";
import { PictureSource, VectorFace } from "./VectorFace";

const asData = (b: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result));
  r.onerror = () => no(r.error);
  r.readAsDataURL(b);
});

export async function svgOf(nodes: readonly VectorNode[], art: VectorArt): Promise<{ svg: string; missing: number }> {
  const held = new Map<string, string>();
  let missing = 0;
  await Promise.all(vectorFiles(nodes).map(async (f) => {
    try {
      const res = await fetchFile(`/files/${f}`);
      if (!res.ok) throw new Error(String(res.status));
      held.set(`/files/${f}`, await asData(await res.blob()));
    } catch {
      missing++;
    }
  }));
  const host = document.createElement("div");
  const root = createRoot(host);
  flushSync(() => root.render(<PictureSource.Provider value={held}><VectorFace nodes={nodes} art={art} width={art.w} height={art.h} /></PictureSource.Provider>));
  const svg = new XMLSerializer().serializeToString(host.querySelector("svg")!).replace(/var\(--font-sans, sans-serif\)/g, "sans-serif");
  root.unmount();
  return { svg, missing };
}

export async function saveSvg(name: string, nodes: readonly VectorNode[], art: VectorArt) {
  const { svg, missing } = await svgOf(nodes, art);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[\\/:*?"<>|]/g, "-") || "drawing"}.svg`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  if (missing) toast(`${missing} picture${missing === 1 ? "" : "s"} couldn't be read and ${missing === 1 ? "is" : "are"} not in the file`, "warn");
}

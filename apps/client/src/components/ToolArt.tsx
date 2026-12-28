/**
 * What the bottom bar adds, as small models (2026-12-27, Josh: "replaced with new 3d illustrative cad style icons that
 * animate particularly the upload icon"): the blocks a section's modes are drawn with (iso.ts), one of them in the select
 * colour. Pointed at, each does what its tool does (toolArt.css): the pencil writes, the picture leaves its tray, the pin
 * drops. Drawn from numbers, so it is sharp at any zoom.
 */
import { faces, line, type Block } from "./iso";
import "./toolArt.css";

export type ToolArtId = "note" | "text" | "table" | "map" | "media" | "voice" | "app" | "slack" | "huddle" | "area" | "video";
type Point = [number, number, number];
/** a block, `lit` when it is the one the tool is about, with what is drawn on it */
interface Part { block: Block; lit?: true; ink?: Point[][] }

const b = (x: number, y: number, z: number, w: number, d: number, h: number): Block => ({ x, y, z, w, d, h });
const person = (x: number, y: number, lit?: true): Part[] => [{ block: b(x, y, 0, 1.7, 1.7, 1.2), lit }, { block: b(x + 0.35, y + 0.35, 1.5, 1, 1, 1), lit }];

/** back to front, in the order they are drawn */
const MODELS: Record<ToolArtId, Part[]> = {
  note: [
    { block: b(0, 0, 0, 4.4, 4.4, 0.5), ink: [0.9, 2, 3.1].map((y, i): Point[] => [[0.7, y, 0.5], [i === 2 ? 2.2 : 3.6, y, 0.5]]) },
    { block: b(2.9, 2.9, 0.7, 0.7, 0.7, 2.6), lit: true },
  ],
  text: [{ block: b(0, 0.2, 0, 4.4, 1.3, 1.1) }, { block: b(1.55, 1.5, 0, 1.3, 2.9, 1.1), lit: true }],
  table: [0, 1, 2].flatMap((r) => [0, 1, 2].map((c): Part => ({ block: b(c * 1.55, r * 1.55, 0, 1.3, 1.3, r ? 0.5 : 0.9), ...(r ? {} : { lit: true as const }) }))),
  map: [
    { block: b(0, 0, 0, 1.4, 4.4, 0.5) },
    { block: b(1.5, 0, 0.35, 1.4, 4.4, 0.5) },
    { block: b(3, 0, 0, 1.4, 4.4, 0.5) },
    { block: b(1.95, 1.95, 1, 0.5, 0.5, 1.1), lit: true },
    { block: b(1.6, 1.6, 2.1, 1.2, 1.2, 1), lit: true },
  ],
  media: [
    { block: b(0, 0, 0, 4.4, 4.4, 0.4) },
    { block: b(0, 0, 0.4, 4.4, 0.4, 0.9) },
    { block: b(0, 0.4, 0.4, 0.4, 4, 0.9) },
    { block: b(1, 1.9, 0.4, 2.5, 0.5, 2.7), lit: true, ink: [[[2.25, 2.4, 1.1], [2.25, 2.4, 2.6]], [[1.6, 2.4, 2], [2.25, 2.4, 2.65], [2.9, 2.4, 2]]] },
    { block: b(4, 0.4, 0.4, 0.4, 4, 0.9) },
    { block: b(0.4, 4, 0.4, 3.6, 0.4, 0.9) },
  ],
  voice: [1.1, 2.6, 1.8, 0.8].map((h, i): Part => ({ block: b(i * 1.2, 1.6, 0, 0.85, 1.3, h), ...(i === 1 ? { lit: true as const } : {}) })),
  app: [{ block: b(0, 0, 0, 4.4, 4.4, 0.5) }, { block: b(0, 0, 0.5, 4.4, 1, 0.4) }, { block: b(1.1, 1.8, 0.9, 2.2, 2, 0.5), lit: true }],
  slack: [
    { block: b(0, 0.8, 0, 4.4, 0.9, 0.6) },
    { block: b(0, 2.7, 0, 4.4, 0.9, 0.6), lit: true },
    { block: b(0.8, 0, 0.6, 0.9, 4.4, 0.6) },
    { block: b(2.7, 0, 0.6, 0.9, 4.4, 0.6) },
  ],
  huddle: [...person(2.6, 0.2), ...person(0.1, 2.5, true)],
  area: [{ block: b(0, 0, 0, 4.4, 4.4, 0.5), ink: [[[0.8, 1.6, 0.5], [0.8, 0.8, 0.5], [1.6, 0.8, 0.5]], [[2.8, 3.6, 0.5], [3.6, 3.6, 0.5], [3.6, 2.8, 0.5]]] }, { block: b(1.3, 1.3, 0.6, 1.8, 1.8, 0.5), lit: true }],
  video: [{ block: b(0, 0.8, 0, 2.9, 2.6, 2) }, { block: b(3.1, 1.4, 0.5, 1.2, 1.4, 1), lit: true }],
};
const DRAWN = Object.fromEntries(
  Object.entries(MODELS).map(([id, parts]) => [id, parts.map((p) => ({ ...faces(p.block), lit: p.lit, ink: p.ink?.map((i) => line(...i)) }))]),
) as Record<ToolArtId, Array<ReturnType<typeof faces> & { lit?: true; ink?: string[] }>>;

export function ToolArt({ tool, size = 28 }: { tool: ToolArtId; size?: number }) {
  return (
    <svg className="mode-art tool-model" data-tool-art={tool} width={size} height={(size * 24) / 28} viewBox="0 0 28 24" aria-hidden>
      {DRAWN[tool].map((p, i) => (
        <g key={i} className={`mode-block is-${i}${p.lit ? " is-lit" : ""}`}>
          <path className="mode-left" d={p.left} />
          <path className="mode-right" d={p.right} />
          <path className="mode-top" d={p.top} />
          {p.ink?.map((d, k) => <path key={k} className="tool-ink" d={d} pathLength={1} />)}
        </g>
      ))}
    </svg>
  );
}

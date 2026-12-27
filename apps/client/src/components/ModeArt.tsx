/**
 * Grid, Flow and Free as three small models (2026-12-26, Josh: "mini 3d icons that animate when you roll over them and
 * have a clean illustrative cad like 3d style"): blocks in the isometric view a drawing gives a part, three tones and one
 * line. Pointed at, each does what its mode does (modeArt.css). Drawn from numbers, so it is sharp at any zoom.
 */
import type { SectionMode } from "@foundation/protocol";
import "./modeArt.css";

interface Block { x: number; y: number; z: number; w: number; d: number; h: number }

/** one unit of the model, in px of the drawing, and where its back corner stands */
const U = 2.6, CX = 14, CY = 6.4;
const COS = Math.cos(Math.PI / 6);
const at = (x: number, y: number, z: number) => `${(CX + (x - y) * COS * U).toFixed(2)} ${(CY + ((x + y) / 2 - z) * U).toFixed(2)}`;
const face = (...corners: [number, number, number][]) => "M" + corners.map((c) => at(...c)).join("L") + "Z";

/** the three faces seen from above, front and right */
function faces({ x, y, z, w, d, h }: Block) {
  const t = z + h, r = x + w, f = y + d;
  return {
    top: face([x, y, t], [r, y, t], [r, f, t], [x, f, t]),
    left: face([x, f, t], [r, f, t], [r, f, z], [x, f, z]),
    right: face([r, y, t], [r, f, t], [r, f, z], [r, y, z]),
  };
}

/** back to front, in the order they are drawn */
const MODELS: Record<SectionMode, Block[]> = {
  // four alike, each in its cell
  grid: [[0, 0], [2.4, 0], [0, 2.4], [2.4, 2.4]].map(([x, y]) => ({ x, y, z: 0, w: 2, d: 2, h: 1.1 })),
  // one after another along a line, and on to the next line
  flow: [{ x: -0.2, y: 0, z: 0, w: 1.5, d: 2, h: 0.8 }, { x: 1.7, y: 0, z: 0, w: 3.1, d: 2, h: 0.8 }, { x: -0.2, y: 2.4, z: 0, w: 3.3, d: 2, h: 0.8 }],
  // one over another, wherever they were put
  free: [{ x: 0, y: 0.6, z: 0, w: 3.4, d: 3.4, h: 0.6 }, { x: 1.6, y: 0, z: 1.7, w: 2.7, d: 2.7, h: 0.6 }],
};
const DRAWN = Object.fromEntries(Object.entries(MODELS).map(([mode, blocks]) => [mode, blocks.map(faces)])) as Record<SectionMode, ReturnType<typeof faces>[]>;

export function ModeArt({ mode, size = 26 }: { mode: SectionMode; size?: number }) {
  return (
    <svg className="mode-art" data-art={mode} width={size} height={(size * 24) / 28} viewBox="0 0 28 24" aria-hidden>
      {DRAWN[mode].map((b, i) => (
        <g key={i} className={"mode-block is-" + i}>
          <path className="mode-left" d={b.left} />
          <path className="mode-right" d={b.right} />
          <path className="mode-top" d={b.top} />
        </g>
      ))}
    </svg>
  );
}

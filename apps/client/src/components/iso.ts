/** Blocks in the isometric view a drawing gives a part: one projection for every small model (ModeArt.tsx, ToolArt.tsx). */
export interface Block { x: number; y: number; z: number; w: number; d: number; h: number }

/** one unit of the model, in px of the 28 × 24 drawing, and where its back corner stands */
const U = 2.6, CX = 14, CY = 6.4;
const COS = Math.cos(Math.PI / 6);
const at = (x: number, y: number, z: number) => `${(CX + (x - y) * COS * U).toFixed(2)} ${(CY + ((x + y) / 2 - z) * U).toFixed(2)}`;
export const line = (...points: [number, number, number][]) => "M" + points.map((c) => at(...c)).join("L");
const face = (...corners: [number, number, number][]) => line(...corners) + "Z";

/** the three faces seen from above, front and right */
export function faces({ x, y, z, w, d, h }: Block) {
  const t = z + h, r = x + w, f = y + d;
  return {
    top: face([x, y, t], [r, y, t], [r, f, t], [x, f, t]),
    left: face([x, f, t], [r, f, t], [r, f, z], [x, f, z]),
    right: face([r, y, t], [r, f, t], [r, f, z], [r, y, z]),
  };
}

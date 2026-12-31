/** How a town lies on its card: seen from the south, 40 degrees down (protocol TOWN_TILT), 8 px a metre at 100 %. Shared by its picture and by the ways that reach it. */
import { deepOf, TOWN_CARD_H, TOWN_CARD_W, TOWN_H, TOWN_TILT, TOWN_W, type City, type Pt } from "@foundation/protocol";
import type { Eye, Sight } from "./studio";

/** how much shorter the ground is drawn going away, and how much of a height is seen */
export const SLANT = Math.sin((TOWN_TILT * Math.PI) / 180);
export const RISE = Math.cos((TOWN_TILT * Math.PI) / 180);

/** what a picture shows: metres across, metres' worth of picture down, and the ground's point at its middle */
export interface Frame {
  w: number;
  h: number;
  mid: Pt;
}
/** a town's: all of its ground, its middle a little north, so what stands tall at the far side has room */
export const frameOf = (c: Pick<City, "head">): Frame => {
  const deep = deepOf(c);
  return { w: TOWN_W, h: (TOWN_W * TOWN_CARD_H) / TOWN_CARD_W + (deep - TOWN_H) * SLANT, mid: [TOWN_W / 2, deep / 2 - 5 / SLANT] };
};
export const gridEye = (k: number, f: Frame): Eye => ({ x: f.mid[0], y: f.mid[1], k, turn: 0, tilt: TOWN_TILT });
/** pixels a metre, for the whole of it in a box */
export const fitted = (w: number, h: number, f: Frame) => Math.min(w / f.w, h / f.h);
/** a point of the ground, in metres of picture from the picture's middle */
export const onCard = (p: Pt, f: Frame): Pt => [p[0] - f.mid[0], (p[1] - f.mid[1]) * SLANT];
/** where a point of the town is on its whole picture, 0 to 1 across and down, and how near (studio.ts `aim`, at the grid's own view) */
export const sightOf = (f: Frame): Sight => (x, y, z) => ({
  x: 0.5 + (x - f.mid[0]) / f.w,
  y: 0.5 + ((y - f.mid[1]) * SLANT - z * RISE) / f.h,
  d: (350 - z * SLANT - (y - f.mid[1]) * RISE) / 850,
});

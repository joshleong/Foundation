/** How a town lies on its card: seen from the south, 40 degrees down (protocol TOWN_TILT), 8 px a metre at 100 %. Shared by its picture and by the ways that reach it. */
import { TOWN_CARD_H, TOWN_CARD_W, TOWN_H, TOWN_TILT, TOWN_W, type Pt } from "@foundation/protocol";
import type { Eye, Sight } from "./studio";

/** how much shorter the ground is drawn going away */
export const SLANT = Math.sin((TOWN_TILT * Math.PI) / 180);
/** what the card shows, metres across and metres' worth of picture down */
export const SEEN = { w: TOWN_W, h: (TOWN_W * TOWN_CARD_H) / TOWN_CARD_W };
/** the ground's point at the card's middle: a little north, so what stands tall at the far side has room */
export const MIDDLE: Pt = [TOWN_W / 2, TOWN_H / 2 - 5 / SLANT];
export const gridEye = (k: number): Eye => ({ x: MIDDLE[0], y: MIDDLE[1], k, turn: 0, tilt: TOWN_TILT });
/** pixels a metre, for the whole of it in a box */
export const fitted = (w: number, h: number) => Math.min(w / SEEN.w, h / SEEN.h);
/** a point of the ground, in metres of picture from the card's middle */
export const onCard = (p: Pt): Pt => [p[0] - MIDDLE[0], (p[1] - MIDDLE[1]) * SLANT];
/** where a point of the town is on its whole picture, 0 to 1 across and down, and how near (studio.ts `aim`, at the grid's own view) */
const RISE = Math.cos((TOWN_TILT * Math.PI) / 180);
export const gridSight: Sight = (x, y, z) => ({
  x: 0.5 + (x - MIDDLE[0]) / SEEN.w,
  y: 0.5 + ((y - MIDDLE[1]) * SLANT - z * RISE) / SEEN.h,
  d: (350 - z * SLANT - (y - MIDDLE[1]) * RISE) / 850,
});

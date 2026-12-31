/**
 * The way up inside a building of storeys, as it is on the floor that is looked at: its lifts in a row, their doors to a
 * lobby, one of the cars standing there; and at either end a stair between walls, a flight up to half a landing and
 * another back over the one that goes down. How many there are and how large is `stackOf` and `stairFor`
 * (packages/protocol/src/townstoreys.ts).
 */
import { LIFT_W, STAIR_W, stairFor, type TownCore } from "@foundation/protocol";
import { block, MAT, rod, straight, wall, type P2, type Site, type Skin } from "./kit";
import { FLOOR, FRAME, METAL, PALE, STONE } from "./pieces";

const SHAFT = 2.3;
const T = 0.18;
const DARK: Skin = { mat: MAT.dark };
const WALLS: Skin = { mat: MAT.stone, tone: 1.02 };
const LIGHT: Skin = { mat: MAT.paper, tone: 1.35 };

function shut(b: Site, a: P2, c: P2, z: number, tall: number, door?: number) {
  const line = straight(a, c);
  wall(b, { path: line, base: () => z, top: () => z + tall, thick: T, step: 60, open: door === undefined ? [] : [{ s: door, w: 1.05, z, h: 2.15, bare: true }], skin: WALLS });
}

/** where each stair and each lift stands, from the left */
export const placesIn = (c: TownCore) => ({
  stairs: c.stairs === 2 ? [c.x0, c.x1 - STAIR_W] : [c.x0],
  lifts: Array.from({ length: c.lifts }, (_, i) => c.x0 + STAIR_W + i * LIFT_W),
});

/** a floor of it: `z` is where one stands, `storey` how far it is to the next, `below` to the last (0: it is the ground) */
export function layCore(b: Site, c: TownCore, z: number, storey: number, below: number, floor: number, seed: number) {
  const m = b.solid;
  const { stairs, lifts } = placesIn(c);
  const plate = (x0: number, x1: number, y0: number, y1: number, at = z + 0.02, skin = FLOOR) => m.flat([x0, y0, at], [x1, y0, at], [x1, y1, at], [x0, y1, at], [0, 0, 1], skin);
  for (const [i, x0] of stairs.entries()) {
    const x1 = x0 + STAIR_W;
    const s = stairFor(storey);
    // its door is to the lobby's side of it; the walls stand all round
    shut(b, [x0, c.y0], [x1, c.y0], z - below / 2, storey + below / 2);
    shut(b, [x1, c.y0], [x1, c.y1], z - below / 2, storey + below / 2);
    shut(b, [x0, c.y1], [x0, c.y0], z - below / 2, storey + below / 2);
    shut(b, [x1, c.y1], [x0, c.y1], z, storey, i ? 0.9 : STAIR_W - 0.9);
    const [a, e] = [x0 + T, x1 - T];
    const half = (e - a - 0.1) / 2;
    const front = c.y1 - T;
    plate(a, e, front - s.landing, front);
    // up on the one side: every step a block as high as it is
    const flights = s.risers / 2;
    const up = i ? e - half : a;
    const down = i ? a : e - half;
    const y0 = front - s.landing;
    for (let k = 0; k < flights - 1; k++) block(m, up + half / 2, y0 - s.tread * (k + 0.5), z, half, s.tread, s.rise * (k + 1), k % 2 ? STONE : PALE);
    const back = y0 - s.tread * (flights - 1);
    block(m, (a + e) / 2, (back + c.y0 + T) / 2, z + storey / 2 - 0.2, e - a, back - c.y0 - T, 0.2, PALE);
    // back over the way down: as much of it as stands under the cut
    for (let k = 0; k < flights - 1; k++) {
      const top = z + storey / 2 + s.rise * (k + 1);
      if (top > m.cut) break;
      block(m, down + half / 2, back + s.tread * (k + 0.5), top - 0.18, half, s.tread, 0.18, k % 2 ? STONE : PALE);
    }
    if (below) {
      const d = stairFor(below);
      const n = d.risers / 2;
      for (let k = 0; k < n - 1; k++) block(m, down + half / 2, y0 - d.tread * (k + 0.5), z - below / 2, half, d.tread, below / 2 - d.rise * (k + 1), k % 2 ? STONE : PALE);
      plate(a, e, c.y0 + T, back, z - below / 2 + 0.02, STONE);
    } else plate(down, down + half, c.y0 + T, y0);
    // the rail between the two
    const x = (a + e) / 2;
    rod(m, [x, y0, z + 0.95], [x, back, z + 0.95 + storey / 2], 0.025, FRAME, 4);
    for (let k = 0; k <= 4; k++) {
      const [y, at] = [y0 + ((back - y0) * k) / 4, z + ((storey / 2) * k) / 4];
      rod(m, [x, y, at], [x, y, at + 0.95], 0.018, FRAME, 4);
    }
  }
  if (!lifts.length) return;
  const [l0, l1] = [lifts[0], lifts[0] + lifts.length * LIFT_W];
  const door = c.y0 + SHAFT;
  // the lobby is before them, open to the floor
  plate(l0, l1, door, c.y1 + 0.3, z + 0.022, { mat: MAT.pave, tone: 1.05 });
  shut(b, [l0, c.y0], [l1, c.y0], z - 1.6, storey + 1.6);
  for (const [i, x] of lifts.entries()) {
    const mid = x + LIFT_W / 2;
    if (i) block(m, x, c.y0 + SHAFT / 2, z - 1.6, 0.14, SHAFT, storey + 1.6, WALLS);
    // one car is always here; where the others are is anyone's guess, and stays so
    const here = i === (floor + seed) % lifts.length;
    for (const [p, q] of [[x + LIFT_W, mid + 0.5], [mid - 0.5, x]] as const) wall(b, { path: straight([p, door], [q, door]), base: () => z, top: () => z + storey, thick: 0.16, step: 60, skin: WALLS });
    if (z + 2.15 < m.cut) block(m, mid, door - 0.08, z + 2.15, 1, 0.16, storey, WALLS);
    block(m, mid + 0.74, door + 0.02, z + 1.05, 0.12, 0.03, 0.24, DARK);
    if (here) {
      plate(mid - 0.82, mid + 0.82, c.y0 + 0.5, door - 0.2, z + 0.03, LIGHT);
      block(m, mid, c.y0 + 0.47, z, 1.64, 0.05, 2.3, METAL);
      for (const k of [-1, 1]) block(m, mid + k * 0.82, c.y0 + 1.27, z, 0.05, 1.6, 2.3, METAL);
      rod(m, [mid - 0.7, c.y0 + 0.54, z + 0.95], [mid + 0.7, c.y0 + 0.54, z + 0.95], 0.025, FRAME, 5);
      // its doors stand open
      for (const k of [-1, 1]) block(m, mid + k * 0.62, door - 0.2, z, 0.3, 0.04, 2.1, METAL);
    } else {
      for (const k of [-1, 1]) block(m, mid + k * 0.25, door - 0.1, z, 0.49, 0.04, 2.12, METAL);
      plate(x + 0.1, x + LIFT_W - 0.1, c.y0 + T, door - 0.12, z - 1.58, DARK);
      // its rails, and what it hangs on
      for (const k of [-1, 1]) block(m, mid + k * 0.88, c.y0 + 1.2, z - 1.6, 0.07, 0.1, storey + 1.6, FRAME);
      for (const k of [-1, 0, 1]) rod(m, [mid + k * 0.1, c.y0 + 1.2, z - 1.6], [mid + k * 0.1, c.y0 + 1.2, z + storey], 0.012, FRAME, 3);
    }
  }
}

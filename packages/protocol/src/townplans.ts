/**
 * How a town can lie (2026-12-30, Josh: "vary the towns a little more, make some paths actual roads with cars, and
 * sidewalks … trains and train stations between the cities, neighborhoods"). Each lay is one idea of a town: a ring and
 * its spokes, two crescents either side of a road, three hamlets on a string. A kind of work has a few that suit it
 * (towns.ts TOWN_WORKS), and the seed says which. Metres from the middle, before the town is turned on its ground.
 *
 * Roads run off the ground, on to the next town, and are driven only as far as their stops (townways.ts); paths are for feet. A quarter is a neighbourhood: a
 * place with a name that its houses are gathered in.
 */
import type { Pt } from "./cities.ts";

const PI = Math.PI;
export interface LaidLine {
  name: string;
  kind: "road" | "path";
  line: Pt[];
}
export interface Laid {
  lines: LaidLine[];
  quarters: Array<{ name: string; at: Pt; r: number }>;
  /** ground that is water, or a wooded rise */
  lands?: Array<{ kind: "water" | "park"; name: string; shape: Pt[] }>;
}
export type TownLay = (roll: () => number) => Laid;

export const arc = (r: number, a0: number, a1: number, cx = 0, cy = 0, squash = 1): Pt[] => {
  const n = Math.max(3, Math.ceil((Math.abs(a1 - a0) * r) / 3.5));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * squash];
  });
};
/** a smooth line through the points */
export const bend = (pts: Pt[]): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
    for (let k = 0; k < 8; k++) {
      const t = k / 8;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return [...out, pts[pts.length - 1]];
};
const road = (name: string, line: Pt[]): LaidLine => ({ name, kind: "road", line });
const path = (name: string, line: Pt[]): LaidLine => ({ name, kind: "path", line });
const polar = (a: number, r: number): Pt => [Math.cos(a) * r, Math.sin(a) * r];
/** a little either way, so no two of one lay are the same */
const about = (roll: () => number, v: number, by: number) => v + (roll() - 0.5) * 2 * by;

/** a round walk about the heart, a road round that, and lanes between */
const rings: TownLay = (roll) => {
  const turn = roll() * 0.5;
  const out = about(roll, 72, 4);
  return {
    lines: [
      road("Outer ring", arc(out, turn + 0.1, turn + 2 * PI - 0.75)),
      road("East road", [polar(turn + 0.1, out), polar(turn + 0.1, 150)]),
      road("West road", [polar(turn + 3.05, out), polar(turn + 3.05, 150)]),
      path("Hearth walk", arc(29, 0, 2 * PI)),
      ...[0.5, 1.75, 3.05, 4.35, 5.4].map((a, i) => path(["Well lane", "Kitchen lane", "Lantern lane", "Elder lane", "Garden lane"][i], [polar(turn + a, 29), polar(turn + a, out)])),
    ],
    quarters: [1.1, 2.4, 3.7, 4.9].map((a, i) => ({ name: ["Kitchen Side", "Old Wells", "Lantern Side", "The Gardens"][i], at: polar(turn + a, 58), r: 27 })),
  };
};
/** two long roads of works, and cuts between */
const lanes: TownLay = (roll) => {
  const [a, b] = [about(roll, -34, 3), about(roll, 35, 3)];
  const [w, e] = [about(roll, -60, 6), about(roll, 62, 6)];
  return {
    lines: [
      road("Long road", [[-150, a], [150, a]]),
      path("Bench lane", [[-112, b], [112, b]]),
      road("East cut", [[e, a], [e, 130]]),
      path("West cut", [[w, -84], [w, 84]]),
      path("Yard cut", [[about(roll, 2, 5), a], [about(roll, 2, 5), b]]),
      path("North cut", [[e, a], [e, -92]]),
    ],
    quarters: [
      { name: "Shavings Row", at: [w - 26, b + 26], r: 26 },
      { name: "Foundry End", at: [e + 26, b - 4], r: 26 },
      { name: "Back Yards", at: [(w + e) / 2, a - 34], r: 28 },
    ],
  };
};
/** a square walk about the heart, and a road that passes by */
const cloister: TownLay = (roll) => {
  const s = about(roll, 44, 2);
  const y = -about(roll, 78, 4);
  return {
    lines: [
      road("Carriage road", bend([[-150, y + 16], [-70, y + 4], [0, y], [70, y + 4], [150, y + 18]])),
      road("Porter’s road", bend([[84, y + 6], [82, -20], [88, 30], [80, 130]])),
      path("Cloister walk", [[-s, -s], [s, -s], [s, s], [-s, s], [-s, -s]]),
      path("North walk", [[0, -s], [0, y]]),
      path("South walk", [[0, s], [0, 100]]),
      path("East walk", [[s, 0], [84, 0]]),
      path("West walk", [[-s, 0], [-112, 0]]),
      path("Reading walk", bend([[-s, s], [-72, 54], [-92, 42], [-110, 50]])),
    ],
    quarters: [
      { name: "Scholars’ Row", at: [-82, -30], r: 26 },
      { name: "South Quiet", at: [-34, 74], r: 26 },
      { name: "Porter’s End", at: [50, 74], r: 24 },
    ],
  };
};
/** one road that bends, and lanes off it */
const ribbon: TownLay = (roll) => {
  const j = () => about(roll, 0, 5);
  const [p, q, r, s] = [[-70, 8 + j()], [-28, 24 + j()], [34, -28 + j()], [74, -4 + j()]] as Pt[];
  return {
    lines: [
      road("Ribbon road", bend([[-150, 46], p, q, [0, -6], r, s, [150, -44]])),
      path("Pencil lane", bend([q, [-20, 58], [-34, 94]])),
      path("Colour lane", bend([r, [26, -64], [38, -98]])),
      road("Model road", bend([s, [70, 36], [50, 66], [56, 130]])),
      path("Light lane", bend([p, [-74, -34], [-50, -62], [-58, -94]])),
      path("Mirror lane", bend([[-60, -48], [-22, -44], [10, -52], [28, -58]])),
    ],
    quarters: [
      { name: "Pencil Bend", at: [-52, 62], r: 26 },
      { name: "Colour Hill", at: [66, -62], r: 26 },
      { name: "The Mirrors", at: [-18, -66], r: 24 },
    ],
  };
};
/** field roads that wander, and paths down to the water */
const fields: TownLay = (roll) => {
  const j = () => about(roll, 0, 6);
  const [a, b, c, d] = [[-66, -40 + j()], [-22, -34 + j()], [16, -8], [58, -14 + j()]] as Pt[];
  return {
    lines: [
      road("Field road", bend([[-150, -4], a, b, c, d, [150, -56]])),
      path("Water path", bend([b, [-38, 6], [-18, 44], [26, 56], [66, 40], [108, 58]])),
      path("Hill path", bend([c, [22, 24], [26, 56]])),
      path("Orchard path", bend([a, [-78, 6], [-70, 48], [-94, 88]])),
      road("Seed road", bend([d, [54, -52], [66, -130]])),
    ],
    quarters: [
      { name: "Waterside", at: [0, 74], r: 28 },
      { name: "Orchard End", at: [-88, 28], r: 26 },
      { name: "Seed Hill", at: [88, 14], r: 24 },
    ],
  };
};
/** a market street through the middle, lanes to either side */
const market: TownLay = (roll) => {
  const j = () => about(roll, 0, 5);
  return {
    lines: [
      road("Market street", [[-150, 0], [150, 0]]),
      path("Weighing lane", bend([[-58 + j(), 0], [-62, 34], [-52, 66], [-58, 98]])),
      path("Lantern lane", bend([[-40 + j(), 0], [-36, -36], [-46, -66], [-40, -98]])),
      road("Quay road", bend([[54, 0], [50, 36], [58, 68], [52, 130]])),
      road("Ledger road", bend([[54, 0], [58, -38], [50, -68], [56, -130]])),
      path("Back lane", bend([[-61, 30], [-20, 46], [20, 44], [50, 36]])),
    ],
    quarters: [
      { name: "Behind the Market", at: [-6, 70], r: 28 },
      { name: "Lantern Court", at: [2, -58], r: 26 },
      { name: "Quayside", at: [88, 48], r: 24 },
    ],
  };
};
/** a road between two crescents of houses */
const crescents: TownLay = (roll) => {
  const [rn, rs] = [about(roll, 58, 4), about(roll, 52, 4)];
  const [xn, xs] = [about(roll, -24, 8), about(roll, 26, 8)];
  return {
    lines: [
      road("Crescent road", bend([[-150, 14], [-74, 4], [0, -2], [74, -6], [150, -20]])),
      path("Upper crescent", [[xn - rn, 2], ...arc(rn, PI, 2 * PI, xn, -16, 0.95), [xn + rn, 0]]),
      path("Lower crescent", [[xs + rs, -4], ...arc(rs, 0, PI, xs, 16, 0.95), [xs - rs, 0]]),
      path("Mews", [[xn, -2], [xn, -16 - rn * 0.95]]),
      path("Lower mews", [[xs, -2], [xs, 16 + rs * 0.95]]),
      road("Hill road", bend([[74, -6], [70, -44], [82, -80], [78, -130]])),
      path("Far walk", bend([[-74, 4], [-66, 40], [-80, 70], [-72, 98]])),
    ],
    quarters: [
      { name: "Upper Crescent", at: [xn, -70], r: 30 },
      { name: "Lower Crescent", at: [xs, 64], r: 28 },
      { name: "Far End", at: [-88, 46], r: 24 },
    ],
  };
};
/**
 * Four avenues across a deep ground and streets down it, a round walk in the middle for the tallest and a round garden
 * in the blocks above and below. The streets go further than the houses do at first: a city is laid out before it is full.
 */
const avenues: TownLay = (roll) => {
  const [n, s] = [about(roll, -46, 2), about(roll, 47, 2)];
  const [w, e] = [about(roll, -47, 2), about(roll, 47, 2)];
  const [far, near] = [n - about(roll, 92, 3), s + about(roll, 92, 3)];
  const mid = (a: number, b: number) => (a + b) / 2;
  const avenue = (name: string, y: number, by: number) => road(name, bend([[-300, y + 2 * by], [-150, y + by], [-60, y], [60, y], [150, y - by], [300, y - 2 * by]]));
  return {
    lines: [
      avenue("High avenue", far, 5),
      avenue("North avenue", n, 6),
      avenue("South avenue", s, -4),
      avenue("Low avenue", near, 5),
      path("West street", [[w, -230], [w, 230]]),
      path("East street", [[e, -230], [e, 230]]),
      path("Hill street", [[w - 72, far], [w - 72, s]]),
      path("Water street", [[e + 72, n], [e + 72, near]]),
      path("Crown walk", arc(24, 0, 2 * PI)),
      path("Crown lane", [[0, n], [0, -24]]),
      path("Fountain lane", [[0, 24], [0, s]]),
      path("Arcade", [[w, 0], [-24, 0]]),
      path("Gallery", [[24, 0], [e, 0]]),
      path("West arcade", [[w, 0], [w - 72, 0]]),
      path("East arcade", [[e, 0], [e + 72, 0]]),
      path("Fern round", arc(17, 0, 2 * PI, 0, mid(far, n))),
      path("Fern lane", [[w, mid(far, n)], [-17, mid(far, n)]]),
      path("Moss lane", [[17, mid(far, n)], [e, mid(far, n)]]),
      path("Tide round", arc(17, 0, 2 * PI, 0, mid(s, near))),
      path("Reed lane", [[w, mid(s, near)], [-17, mid(s, near)]]),
      path("Sand lane", [[17, mid(s, near)], [e, mid(s, near)]]),
    ],
    quarters: [
      { name: "Westgate", at: [-78, 24], r: 26 },
      { name: "Eastgate", at: [78, -22], r: 26 },
      { name: "The Terraces", at: [20, 78], r: 28 },
      { name: "Fern Side", at: [-20, -80], r: 28 },
    ],
  };
};
/** a lake, woods on the rises about it, a road that looks in from either side, and a path that goes round */
const wild: TownLay = (roll) => {
  const [cx, cy] = [about(roll, 8, 8), about(roll, 10, 6)];
  const wave = [0, 1, 2].map(() => roll() * 6.28);
  const size = about(roll, 37, 4);
  // a shore of bays and points; the path keeps its distance from it
  const shore = (a: number, out: number): Pt => {
    const r = size * (1 + 0.16 * Math.sin(2 * a + wave[0]) + 0.1 * Math.sin(3 * a + wave[1]) + 0.04 * Math.sin(5 * a + wave[2])) + out;
    return [cx + Math.cos(a) * r * 1.22, cy + Math.sin(a) * r * 0.86];
  };
  const round = (out: number, n = 64) => Array.from({ length: n + 1 }, (_, i) => shore((i / n) * 2 * PI, out));
  const blob = (x: number, y: number, r: number): Pt[] => Array.from({ length: 24 }, (_, i): Pt => {
    const a = (i / 24) * 2 * PI;
    const q = r * (1 + 0.14 * Math.sin(2 * a + wave[1]) + 0.08 * Math.sin(3 * a + wave[0]));
    return [x + Math.cos(a) * q, y + Math.sin(a) * q];
  });
  const [west, east] = [shore(PI, 7), shore(-0.35, 7)];
  return {
    lines: [
      road("Lake road", bend([[-150, cy - 26], [-104, cy - 18], west])),
      path("Shore path", round(7)),
      road("Ridge road", bend([east, [east[0] + 18, -34], [98, -56], [122, -72], [160, -96]])),
      path("Wood path", bend([shore(1.9, 7), [-34, 70], [-60, 84]])),
      path("High path", bend([shore(-1.9, 7), [-30, -62], [-58, -84]])),
    ],
    quarters: [
      { name: "Landing", at: [-86, 6], r: 26 },
      { name: "Far Shore", at: [80, 26], r: 24 },
    ],
    lands: [
      { kind: "water", name: "The lake", shape: round(0, 48).slice(0, -1) },
      { kind: "park", name: "North wood", shape: blob(24, -74, 27) },
      { kind: "park", name: "West wood", shape: blob(-84, -52, 24) },
      { kind: "park", name: "South wood", shape: blob(28, 80, 24) },
      { kind: "park", name: "East wood", shape: blob(98, -8, 20) },
    ],
  };
};
/** three small rounds of houses on one road, each its own neighbourhood */
const hamlets: TownLay = (roll) => {
  const spots: Array<[Pt, number]> = [[[-70, about(roll, -38, 4)], 24], [[about(roll, 4, 6), 52], 25], [[74, about(roll, -48, 4)], 23]];
  const names = [["West Green", "Finches"], ["South Green", "Low Orchard"], ["East Green", "High Orchard"]];
  const on: Pt[] = [[-66, 14], [2, 2], [72, 0]];
  return {
    lines: [
      road("Green road", bend([[-150, 34], on[0], [-30, 8], on[1], [38, 4], on[2], [150, -30]])),
      road("Mill road", bend([on[0], [-58, 50], [-66, 84], [-60, 130]])),
      ...spots.flatMap(([[x, y], r], i): LaidLine[] => {
        const a = Math.atan2(on[i][1] - y, on[i][0] - x);
        return [path(`${names[i][0]} walk`, arc(r, a, a + 2 * PI, x, y)), path(`${names[i][0]} lane`, [on[i], [x + Math.cos(a) * r, y + Math.sin(a) * r]])];
      }),
      path("Between lane", bend([[-46, -42], [-8, -56], [30, -46], [51, -48]])),
    ],
    quarters: spots.map(([at, r], i) => ({ name: names[i][roll() > 0.5 ? 1 : 0], at, r: r + 17 })),
  };
};
/** three roads along a slope, one over another, and steps between */
const terraces: TownLay = (roll) => {
  const b = about(roll, 10, 4);
  const along = (y: number, x = 112): Pt[] => bend([[-x, y + b], [-x / 2, y - b * 0.4], [0, y - b], [x / 2, y - b * 0.3], [x, y + b * 0.8]]);
  const steps = (x: number, y0: number, y1: number): Pt[] => [[x, y0], [x + about(roll, 0, 3), y1]];
  return {
    lines: [
      road("Middle terrace", along(0, 150)),
      path("Upper terrace", along(-52)),
      path("Lower terrace", along(54)),
      path("West steps", steps(-62, -56, 54)),
      path("Well steps", steps(-6, -b, 54 - b)),
      road("Terrace hill", bend([[58, -3], [62, -50], [54, -84], [58, -130]])),
      path("East steps", steps(56, -3, 52)),
      path("High steps", steps(-14, -52 - b, -96)),
    ],
    quarters: [
      { name: "Upper Terrace", at: [-46, -76], r: 28 },
      { name: "Lower Terrace", at: [22, 78], r: 30 },
      { name: "Sunny Side", at: [-84, 28], r: 22 },
    ],
  };
};
/** two roads that meet in a round, a quarter in each corner */
const cross: TownLay = (roll) => {
  const r = 31;
  const [n, e] = [about(roll, 0, 0.12), about(roll, 0, 0.1)];
  const corner = (a: number): Pt[] => arc(66, a + 0.42, a + PI / 2 - 0.42);
  return {
    lines: [
      road("The round", arc(r, 0, 2 * PI)),
      road("East road", [polar(e, r), polar(e, 150)]),
      road("West road", [polar(PI + e, r), polar(PI + e, 150)]),
      road("North road", [polar(-PI / 2 + n, r), polar(-PI / 2 + n, 130)]),
      path("South walk", [polar(PI / 2 + n, r), polar(PI / 2 + n, 104)]),
      ...[0, 1, 2, 3].flatMap((i): LaidLine[] => {
        const a = (i * PI) / 2;
        const names = ["Orchard", "Baker’s", "Old", "Hill"][i];
        return [path(`${names} walk`, corner(a)), path(`${names} lane`, [polar(a + PI / 4, r), polar(a + PI / 4, 92)])];
      }),
    ],
    quarters: [0, 1, 2, 3].map((i) => ({ name: ["Orchard Quarter", "Baker’s Quarter", "Old Quarter", "Hill Quarter"][i], at: polar((i * PI) / 2 + PI / 4, 74), r: 27 })),
  };
};

export const TOWN_LAYS = { rings, lanes, cloister, ribbon, fields, market, crescents, hamlets, terraces, cross, avenues, wild } as const satisfies Record<string, TownLay>;
export type TownLayKind = keyof typeof TOWN_LAYS;

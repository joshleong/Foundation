/** The orbits a wait is drawn with (Loading.tsx), read from its words: the same words, the same figure. */
export interface Orbit {
  r: number;
  /** how far it leans, and how nearly it is seen edge on */
  tilt: number;
  flat: number;
  dotted: boolean;
  dots: number;
  bead: "dot" | "dash" | "arrow";
  seconds: number;
  /** where on its orbit the bead starts, 0 to 1 */
  from: number;
  back: boolean;
}

const BEADS: Array<Orbit["bead"][]> = [
  ["dot", "dash", "arrow"],
  ["dash", "arrow", "dot"],
  ["arrow", "dot", "dash"],
  ["dash", "dot", "arrow"],
  ["dot", "arrow", "dash"],
  ["arrow", "dash", "dot"],
];

export function loadingFigure(words: string): Orbit[] {
  let seed = 2166136261;
  for (const c of words) seed = Math.imul(seed ^ c.codePointAt(0)!, 16777619);
  const roll = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const beads = BEADS[Math.floor(roll() * BEADS.length)];
  const dotted = Math.floor(roll() * 3);
  const lean = roll() * 180;
  return beads.map((bead, i) => ({
    r: 44 - i * 11,
    tilt: Math.round(lean + i * (40 + roll() * 40)),
    flat: Math.round((0.62 + roll() * 0.38) * 100) / 100,
    dotted: i === dotted,
    dots: 40 - i * 8,
    bead,
    seconds: Math.round((2.6 + i * 1.1 + roll() * 1.6) * 10) / 10,
    from: Math.round(roll() * 100) / 100,
    back: roll() < 0.4,
  }));
}

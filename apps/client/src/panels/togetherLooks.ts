/**
 * How each person in a huddle's group is drawn (panels/Together.tsx; DESIGN.md, "Together"). One look per person,
 * steady for a name, and decided for the row as a whole: neighbours never share a colour and heads lean inward.
 */

/** the people colours in tokens.css: --color-people-0…5 */
export const PEOPLE_HUES = 6;
export const HAIRS = 5;
/** how far a shorter person stands below the tallest, in the figure's own units (its box is 100 wide) */
export const DROPS = [0, 7, 14, 20] as const;

export interface FigureLook {
  hue: number;
  hair: number;
  drop: (typeof DROPS)[number];
  /** which way the head tips: toward the middle of the row */
  lean: -1 | 0 | 1;
}

function hash(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  return h;
}

export function togetherLooks(keys: string[]): FigureLook[] {
  const mid = (keys.length - 1) / 2;
  const out: FigureLook[] = [];
  keys.forEach((key, i) => {
    const h = hash(key.trim().toLowerCase());
    let hue = h % PEOPLE_HUES;
    // a person keeps their colour unless the one or two people before them in the row already wear it
    for (let n = 0; n < PEOPLE_HUES && (hue === out[i - 1]?.hue || hue === out[i - 2]?.hue); n++) hue = (hue + 1) % PEOPLE_HUES;
    let drop = DROPS[(h >>> 5) % DROPS.length];
    if (drop === out[i - 1]?.drop) drop = DROPS[(DROPS.indexOf(drop) + 1) % DROPS.length];
    out.push({ hue, hair: (h >>> 9) % HAIRS, drop, lean: i < mid ? 1 : i > mid ? -1 : 0 });
  });
  return out;
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

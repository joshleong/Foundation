/** What a person typed or picked in the drawing's panel, as a value: a figure, a colour. */

/** what was typed as a number: a sum ("120/2") too; null when it isn't one */
export function readNumber(text: string): number | null {
  const m = /^\s*([-−]?[\d.,]+)\s*(?:([-+*/])\s*(-?[\d.,]+))?\s*(?:%|°|px)?\s*$/.exec(text);
  if (!m) return null;
  const [a, b] = [Number(m[1]!.replace("−", "-").replace(",", ".")), Number(m[3]?.replace(",", "."))];
  const v = m[2] === "+" ? a + b : m[2] === "-" ? a - b : m[2] === "*" ? a * b : m[2] === "/" ? a / b : a;
  return Number.isFinite(v) ? v : null;
}

/** a colour as a person picks one: which hue, how much of it, how light */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function toHsv(hex: string): Hsv {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const [v, least] = [Math.max(r, g, b), Math.min(r, g, b)];
  const d = v - least;
  const h = !d ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: v ? d / v : 0, v };
}
export function toHex({ h, s, v }: Hsv): string {
  const part = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(clamp(v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, "0");
  };
  return `#${part(5)}${part(3)}${part(1)}`;
}
/** what was typed as a colour ("fc3", "#325BB4"), whole; null when it isn't one */
export function readHex(text: string): string | null {
  const hex = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(text.trim())?.[1];
  return hex ? `#${hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex}`.toLowerCase() : null;
}

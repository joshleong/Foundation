/**
 * A number as people write it in a cell. Charts read a table's cells with it, and formulas read money with it
 * (sheet/evaluate.ts), so a chart and a total of one column never disagree.
 */

export const CURRENCY: Record<string, string> = { USD: "$", US$: "$", EUR: "€", GBP: "£", JPY: "¥", INR: "₹" };
export const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, thousands: 1e3, m: 1e6, mm: 1e6, mn: 1e6, million: 1e6, millions: 1e6, b: 1e9, bn: 1e9, billion: 1e9, billions: 1e9, t: 1e12, tn: 1e12, trillion: 1e12, trillions: 1e12 };
/** a unit as written after a number: MW, kWh, °C, m2, kg/m3, days; never a sentence */
const UNIT = /^(?:[a-zµμ°Ω][a-zµμ°Ω]{0,9}[23²³]?(?:\/[a-zµμ°Ω]{1,9}[23²³]?)?)$/i;
export const BLANK = /^(?:|[-–—]+|n\/?a|tbd|none|null|\?)$/i;

export interface ReadNumber {
  value: number;
  /** "$", "%", "MW", "$/MWh"; "" for a bare number */
  unit: string;
}

/**
 * One cell as a number: 1250000, "1,250,000", "$1,250,000", "$1.2M", "(1,200)", "12.5%", "3.2 MW", "1.2k".
 * null when it is empty or says it is unknown (a gap); undefined when it says something that isn't a number.
 * `known` is the unit the chart is in: "300K" on a chart in K is 300 kelvin, not 300 thousand.
 */
export function readNumber(cell: string | number | null | undefined, known = ""): ReadNumber | null | undefined {
  if (typeof cell === "number") return Number.isFinite(cell) ? { value: cell, unit: "" } : undefined;
  const s = (cell ?? "").replace(/[\u00a0\u202f]/g, " ").trim();
  if (BLANK.test(s)) return null;
  const m = /^(\()?\s*([-+−])?\s*(US\$|[$€£¥₹]|(?:USD|EUR|GBP|JPY|INR)\s)?\s*([-+−])?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(e[+-]?\d{1,3})?(\s*)([^)]*)(\))?$/i.exec(s);
  if (!m) return undefined;
  const [, open, sign1, cur, sign2, digits, exp, gap, tail, close] = m;
  if (!!open !== !!close || (sign1 && sign2)) return undefined;
  let value = Number(digits!.replace(/,/g, "") + (exp ?? ""));
  if (!Number.isFinite(value)) return undefined;
  if (open || /[-−]/.test(sign1 ?? sign2 ?? "")) value = -value;
  let rest = tail!.trim();
  let unit = cur ? (CURRENCY[cur.trim().toUpperCase()] ?? cur.trim()) : "";
  // a scale: "$1.2M", "1.2M", "12k", "1.2 million". "3 M" without a currency is a unit as written, not a million
  const sc = /^([a-z]+)(?=$|[\s/])/i.exec(rest);
  const scale = sc && SCALE[sc[1]!.toLowerCase()];
  if (scale && rest !== known && (unit || /^(?:bn|mn|tn|[a-z]{4,})$/i.test(sc[1]!) || (!gap && /^(?:k|K|M|MM|B|T)$/.test(sc[1]!)))) {
    value *= scale;
    rest = rest.slice(sc[0].length).trim();
  }
  if (!unit && CURRENCY[rest.toUpperCase()]) {
    unit = CURRENCY[rest.toUpperCase()]!;
    rest = "";
  }
  if (rest === "%") return unit ? undefined : { value, unit: "%" };
  if (!rest) return { value, unit };
  // a price by something: "$45/MWh"
  if (unit) return /^\/\s*/.test(rest) && UNIT.test(rest.slice(1).trim()) ? { value, unit: `${unit}/${rest.slice(1).trim()}` } : undefined;
  return UNIT.test(rest) ? { value, unit: rest } : undefined;
}

/** one amount of money: "$4,200", "€1.2M", "($300)", "500 USD", "$45/MWh"; null for anything else, a bare number included */
export function readMoney(cell: string): ReadNumber | null {
  if (!/[$€£¥₹]|USD|EUR|GBP|JPY|INR/i.test(cell)) return null;
  const n = readNumber(cell);
  return n && /^[$€£¥₹]/.test(n.unit) ? n : null;
}

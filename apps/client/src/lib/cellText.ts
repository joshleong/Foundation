/**
 * How a table cell's computed value reads, shared by both renderers (the web
 * table in components/TableView.tsx and the Rune scene in rune/scene.ts).
 */
export function formatValue(v: number | string | boolean | null, year = false): string {
  if (v === null) return "";
  if (typeof v === "number") {
    if (!isFinite(v)) return "#NUM";
    const abs = Math.abs(v);
    if (abs !== 0 && (abs >= 1e12 || abs < 1e-6)) return v.toExponential(3);
    if (year) return String(v);
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 }).format(v);
  }
  return String(v);
}

const YEAR = /^(?:19|20)\d\d$/;

/**
 * The columns that hold years (2026-12-22): every number typed in one is a whole 1900 to 2099, so it is written 2027 and
 * not 2,027. One other number in the column (a formula, 1,250, 12.5) and it is a column of amounts.
 */
export function yearColumns(cells: Iterable<[string, { raw: string; value: unknown }]>): Set<number> {
  const years = new Set<number>();
  const amounts = new Set<number>();
  for (const [coord, cell] of cells) {
    if (typeof cell.value !== "number") continue;
    (YEAR.test(cell.raw.trim()) ? years : amounts).add(Number(coord.slice(0, coord.indexOf(","))));
  }
  for (const c of amounts) years.delete(c);
  return years;
}

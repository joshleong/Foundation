/**
 * The four lists of one WoodForm design, as rows with a header (shared by export.mjs and editor.mjs, so the tables
 * and the page say the same thing). Everything is computed by Vision's own package (`wf`), never here.
 *
 *   parameters   one row per value a person may set (the names import.mjs takes back)
 *   cutlist      one row per kind of part to cut
 *   sheets       one row per sheet the parts are nested on
 *   checks       one row per check WoodForm makes of the design
 */

const r1 = (n) => Math.round(n * 10) / 10;

/** the design's lists, and what they were made from (its parts, the nest, the checks) */
export function listsOf(wf, d) {
  const parameters = [
    ["name", "label", "value", "unit"],
    ["name", "Name", d.name, ""],
    ["width", "Space width", d.space.w, "mm"],
    ["depth", "Space depth", d.space.d, "mm"],
    ["height", "Space height", d.space.h, "mm"],
    ["clearance", "Clearance all round", d.clearance, "mm"],
    ["cutter", "End mill diameter", d.tooling.flat_d, "mm"],
    ...d.stocks.flatMap((s) => [
      [`stock.${s.id}.thickness`, `${s.name} ${s.id}: measured thickness`, s.t, "mm"],
      [`stock.${s.id}.sheet_length`, `${s.name} ${s.id}: sheet length`, s.sheet.l, "mm"],
      [`stock.${s.id}.sheet_width`, `${s.name} ${s.id}: sheet width`, s.sheet.w, "mm"],
    ]),
  ];
  const parts = wf.partsOf(d);
  const nest = wf.nestParts(parts, d);
  const cutlist = [
    ["count", "part", "length_mm", "width_mm", "thickness_mm", "stock", "note"],
    ...wf.cutList(parts, d).map((r) => [r.count, r.name, r1(r.l), r1(r.w), r1(r.t), r.stock, r.note]),
  ];
  const sheets = [
    ["stock", "thickness_mm", "sheet", "parts", "used_pct", "sheet_length_mm", "sheet_width_mm", "programs", "cut_minutes"],
    ...nest.sheets.map((s) => {
      const programs = wf.sheetPrograms(s, parts, d);
      return [s.stock.name, s.stock.t, s.n, s.placements.length, Math.round(s.used * 100), s.stock.sheet.l, s.stock.sheet.w, programs.length, r1(programs.reduce((m, p) => m + p.minutes, 0))];
    }),
  ];
  // a part too big for its sheet is one of the checks (a fail), not a sheet
  const found = wf.checkDesign(d);
  const checks = [["level", "check", "detail", "ref"], ...found.map((c) => [c.level, c.name, c.detail, c.ref ?? ""])];
  return { lists: { parameters, cutlist, sheets, checks }, parts, nest, found };
}

/**
 * The grid's own lines and labels, shared by both renderers (the web grid in
 * components/GridViewport.tsx and the Rune scene in rune/scene.ts).
 */

/** a column's spreadsheet name: A, B … Z, AA … */
export function colName(col: number): string {
  let s = "";
  let n = col;
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

export interface GutterRun {
  axis: "col" | "row";
  index: number;
  from: number;
  to: number;
  interior: boolean;
}

/**
 * Each track boundary split into runs: where it divides two sections (or
 * empty cells) it is a real edge; where one merged section spans across it,
 * it is interior.
 */
export function gutterRuns(grid: { cols: number[]; rows: number[] }, sections: Array<{ c0: number; c1: number; r0: number; r1: number }>): GutterRun[] {
  const out: GutterRun[] = [];
  for (const axis of ["col", "row"] as const) {
    const bounds = (axis === "col" ? grid.cols : grid.rows).length - 1;
    const along = (axis === "col" ? grid.rows : grid.cols).length;
    for (let i = 0; i < bounds; i++) {
      let run: GutterRun | null = null;
      for (let k = 0; k < along; k++) {
        const interior = sections.some((s) =>
          axis === "col" ? s.c0 <= i && s.c1 >= i + 1 && s.r0 <= k && k <= s.r1 : s.r0 <= i && s.r1 >= i + 1 && s.c0 <= k && k <= s.c1,
        );
        if (run && run.interior === interior) run.to = k;
        else {
          run = { axis, index: i, from: k, to: k, interior };
          out.push(run);
        }
      }
    }
  }
  return out;
}

/**
 * The grab areas along the track boundaries: `gutterRuns`, with each real edge cut again wherever the
 * sections on either side of it change (2026-11-18, Josh: "it should just highlight the current grid size
 * that has been expanded to"). A boundary's line still runs as far as it divides sections, but what lights
 * under the pointer, and what the knob rides along, is the stretch between one pair of neighbours: from the
 * top of that section's edge to the bottom of it, and no further. A boundary running inside merged sections
 * is cut the same way, one stretch per section it crosses.
 */
export function gutterSegments(grid: { cols: number[]; rows: number[] }, sections: Array<{ c0: number; c1: number; r0: number; r1: number }>): GutterRun[] {
  const at = (c: number, r: number) => sections.findIndex((s) => s.c0 <= c && c <= s.c1 && s.r0 <= r && r <= s.r1);
  const out: GutterRun[] = [];
  for (const run of gutterRuns(grid, sections)) {
    let seg: GutterRun | null = null;
    let was = "";
    for (let k = run.from; k <= run.to; k++) {
      const pair = run.axis === "col" ? `${at(run.index, k)}|${at(run.index + 1, k)}` : `${at(k, run.index)}|${at(k, run.index + 1)}`;
      if (seg && pair === was) seg.to = k;
      else {
        seg = { ...run, from: k, to: k };
        out.push(seg);
        was = pair;
      }
    }
  }
  return out;
}

/**
 * The section lines a person has picked to resize together (2026-12-04, Josh: "it should select all the
 * vertical or horizontal section lines with ctrl + space + selecting a selection line to make it easier to
 * resize everything"). A line is a track boundary: line `i` of an axis is the far edge of track `i`, so moving
 * it resizes that track. Lines are picked on one axis at a time.
 */
export interface LinePick {
  axis: "col" | "row";
  lines: number[];
}

/**
 * The grid's outer edges as grab areas (2026-12-09, Josh: "we should be able to expand the sections at the outer
 * edges of the grid or sections as well"). Line −1 is the near edge (left of the first column, top of the first
 * row); line n−1 is the far edge of the last track. Each edge is cut once per section (or empty cell) along it,
 * like `gutterSegments`, so what lights and what the knob rides is that section's own outer side.
 */
export function edgeSegments(grid: { cols: number[]; rows: number[] }, sections: Array<{ c0: number; c1: number; r0: number; r1: number }>): GutterRun[] {
  const at = (c: number, r: number) => sections.findIndex((s) => s.c0 <= c && c <= s.c1 && s.r0 <= r && r <= s.r1);
  const out: GutterRun[] = [];
  for (const axis of ["col", "row"] as const) {
    const n = (axis === "col" ? grid.cols : grid.rows).length;
    const along = (axis === "col" ? grid.rows : grid.cols).length;
    if (!n || !along) continue;
    for (const index of [-1, n - 1]) {
      const track = index < 0 ? 0 : n - 1;
      let seg: GutterRun | null = null;
      let was = -2;
      for (let k = 0; k < along; k++) {
        const who = axis === "col" ? at(track, k) : at(k, track);
        // a section is one stretch however many tracks it runs along; an empty cell is its own
        if (seg && who === was && who !== -1) seg.to = k;
        else {
          seg = { axis, index, from: k, to: k, interior: false };
          out.push(seg);
          was = who;
        }
      }
    }
  }
  return out;
}

/** a drag of the near edge (line −1) by `delta` world px: the first track grows as the edge moves out */
export function dragNearEdge(orig: number[], delta: number, min: number, max = Infinity): Map<number, number> {
  return new Map([[0, Math.max(min, Math.min(max, Math.round(orig[0] - delta)))]]);
}

/**
 * The lines of an axis that can be grabbed and picked: those that divide sections somewhere along their length,
 * and the far edge of the last track (the near edge is dragged alone: it moves the grid's origin).
 */
export function grabbableLines(grid: { cols: number[]; rows: number[] }, sections: Array<{ c0: number; c1: number; r0: number; r1: number }>, axis: "col" | "row"): number[] {
  const out = new Set<number>();
  const n = (axis === "col" ? grid.cols : grid.rows).length;
  if (n) out.add(n - 1);
  for (const r of gutterRuns(grid, sections)) if (r.axis === axis && !r.interior) out.add(r.index);
  return [...out].sort((a, b) => a - b);
}

/**
 * The tracks' new sizes for a drag of line `index` by `delta` (world px), from their sizes when it began.
 * Alone, the line's own track takes the whole delta. Picked with others, every picked track grows by the same
 * amount, chosen so the line under the pointer stays under it: if k picked lines sit at or before it, each
 * grows by delta / k. A track never goes under `min`.
 */
export function dragLines(orig: number[], index: number, delta: number, pick: number[] | null, min: number, max = Infinity): Map<number, number> {
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));
  const out = new Map<number, number>();
  if (!pick || pick.length < 2 || !pick.includes(index)) {
    out.set(index, clamp(orig[index] + delta));
    return out;
  }
  const k = pick.filter((i) => i <= index).length;
  const each = delta / k;
  for (const i of pick) if (i >= 0 && i < orig.length) out.set(i, clamp(orig[i] + each));
  return out;
}

/** the next grabbable line past the picked ones in a direction (+1 later, −1 earlier), or the pick as it was */
export function extendPick(pick: LinePick, lines: number[], dir: 1 | -1): LinePick {
  const have = new Set(pick.lines);
  const edge = dir > 0 ? Math.max(...pick.lines) : Math.min(...pick.lines);
  const next = dir > 0 ? lines.find((l) => l > edge && !have.has(l)) : [...lines].reverse().find((l) => l < edge && !have.has(l));
  if (next === undefined) return pick;
  return { axis: pick.axis, lines: [...pick.lines, next].sort((a, b) => a - b) };
}

/** what a click on line `index` makes of the pick: the zoom key takes the whole axis, Shift adds or drops one */
export function clickPick(pick: LinePick | null, axis: "col" | "row", index: number, mods: { all: boolean; add: boolean }, lines: number[]): LinePick | null {
  if (mods.all) return { axis, lines: [...lines] };
  const same = pick && pick.axis === axis ? pick.lines : [];
  if (mods.add) {
    const next = same.includes(index) ? same.filter((l) => l !== index) : [...same, index].sort((a, b) => a - b);
    return next.length ? { axis, lines: next } : null;
  }
  if (same.length === 1 && same[0] === index) return null; // a second click on the only picked line lets it go
  return { axis, lines: [index] };
}

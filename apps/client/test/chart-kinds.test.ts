/**
 * Every kind of chart (src/charts, docs/charts.md) against the same rules: it draws at any size, nothing it draws is not
 * a number, its words stay in the card, every row can be read, and it says no in words. Made-up numbers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHART_KINDS, CHART_TYPES, chartCard, chartData, chartDocFrom, readDay, sayChart, sayDay, seriesMax, type ChartDoc, type ChartPoints, type ChartType } from "@foundation/protocol";
import { chartScene } from "../src/charts/index.ts";
import { curve, curveY, type Pt } from "../src/charts/scene.ts";
import { lineAt, runLine } from "../src/charts/process.ts";
import { tiles } from "../src/charts/parts.ts";
import { textWidth } from "../src/panels/chartLayout.ts";

type Rows = (string | number)[][];
const read = (rows: Rows, spec: Omit<ChartDoc, "table">) => chartData({ table: "t", ...spec }, { name: "Sample", cells: Object.fromEntries(rows.flatMap((r, y) => r.map((v, x) => [`${x},${y}`, v] as const))) });
const points = (rows: Rows, spec: Omit<ChartDoc, "table">): ChartPoints => {
  const d = read(rows, spec);
  assert.ok(d.ok, d.ok ? "" : d.why);
  return d;
};
const col = (...names: string[]) => names.map((column) => ({ column }));
const PLACES: Rows = [["Site", "Low", "Now", "Goal"], ["Assembly hall", 20, 46, 60], ["Harbour line two", 12, 31, 30], ["Winding shop", 9, 18, 25], ["Test cell", 3, 5, 10]];
const FLOW: Rows = [["From", "To", "Units"], ["Mill", "Shop", 40], ["Works", "Shop", 25], ["Shop", "Homes", 50], ["Shop", "Offices", 15]];
const WORK: Rows = [["Work", "Start", "End", "Kind"], ["Prototype", "2026-01", "2026-05", "Done"], ["Listing", "2026-09", "2027-03", "Planned"], ["Launch", "2027-10", "", "Planned"]];
const PAIRS: Rows = [["Area", "Load", "People"], ["60 m²", "1.6 kW", 2], ["120 m²", "3.1 kW", 4], ["200 m²", "", 3], ["240 m²", "6 kW", 5]];
/** a table each kind can draw */
const sample = (type: ChartType, focus?: string): ChartPoints => {
  const kind = CHART_KINDS[type] as { least?: number };
  if (type === "sankey") return points(FLOW, { type, x: "From", to: "To", series: col("Units"), focus });
  if (type === "timeline") return points(WORK, { type, x: "Work", series: col("Start", "End"), group: "Kind", focus });
  if (type === "scatter") return points(PAIRS, { type, x: "Area", series: col("Load"), size: "People", focus });
  if (type === "bullet") return points(PLACES, { type, x: "Site", series: col("Now"), target: "Goal", focus });
  return points(PLACES, { type, x: "Site", series: col(...["Low", "Now", "Goal"].slice(0, kind.least ?? 1)), focus });
};

test("every kind draws at every size: real numbers, words inside the card, and a stop for what can be read", () => {
  for (const type of CHART_TYPES)
    for (const w of [160, 300, 560, 1200, 1700]) {
      const s = chartScene(sample(type), { w, h: Math.max(110, w * 0.55) });
      const where = `${type} at ${w}`;
      const drawn = JSON.stringify([s.shapes.map((q) => q.d), s.words.map((t) => [t.x, t.y]), s.stops.map((q) => [q.x, q.y ?? 0, q.on])]);
      assert.ok(!/NaN|Infinity|undefined|null/.test(drawn), `${where}: ${/.{40}(NaN|Infinity|undefined|null).{20}/.exec(drawn)?.[0]}`);
      assert.ok(s.shapes.length > 0 && s.stops.length > 0 && s.font >= 11, where);
      assert.ok(s.shapes.length < 400, `${where}: ${s.shapes.length} elements`);
      for (const t of s.words) {
        const wide = Math.max(...t.lines.map((l) => textWidth(l, s.font)));
        const x = t.anchor === "end" ? t.x - wide : t.anchor === "middle" ? t.x - wide / 2 : t.x;
        // the card has 16 px round the plot
        if (w >= 300) assert.ok(x >= -8 && x + wide <= w + 16 && t.y > 0 && t.y <= s.h + 8, `${where}: “${t.lines.join(" ")}” at ${Math.round(x)}–${Math.round(x + wide)}, ${Math.round(t.y)} of ${w}×${Math.round(s.h)}`);
      }
      assert.ok(s.stops.every((q) => q.title && q.rows.length), `${where}: every stop says something`);
    }
});

test("the same numbers draw the same picture, dots and all", () => {
  for (const type of CHART_TYPES) assert.deepEqual(chartScene(sample(type), { w: 500, h: 300 }), chartScene(sample(type), { w: 500, h: 300 }), type);
});

test("the accent is worn by what the chart is about", () => {
  const at = (focus?: string) => chartScene(sample("bar", focus), { w: 500, h: 300 }).shapes.filter((s) => s.cls === "chart-bar" && s.tone === 5).map((s) => s.i);
  assert.deepEqual(at(), [0], "the highest, when nothing is said");
  assert.deepEqual(at("winding shop"), [2]);
  const lost = read(PLACES, { type: "bar", x: "Site", series: col("Now"), focus: "Nowhere" });
  assert.ok(lost.ok && lost.notes.some((n) => n.includes("Nowhere")), "one that isn't there is named");
});

test("a kind that can't answer says why in a sentence", () => {
  const why = (rows: Rows, spec: Omit<ChartDoc, "table">) => { const d = read(rows, spec); assert.ok(!d.ok); return d.why; };
  assert.match(why(FLOW, { type: "sankey", x: "From", series: col("Units") }), /“to”/);
  assert.match(why(PLACES, { type: "bullet", x: "Site", series: col("Now") }), /“target”/);
  assert.match(why(PLACES, { type: "band", x: "Site", series: col("Now") }), /low, the middle and the high/);
  assert.match(why(WORK, { type: "timeline", x: "Work", series: col("Start") }), /when each row starts/);
  assert.match(why(PLACES, { type: "scatter", x: "Site", series: col("Now") }), /numbers along the bottom/);
  assert.match(why(PLACES, { type: "bullet", x: "Site", series: col("Now"), target: "Hope" }), /Hope/);
});

test("the headline is worked out from the cells, and a pin stands on a row that is there", () => {
  const h = (headline: ChartDoc["headline"]) => points(PLACES, { type: "bar", x: "Site", series: col("Now"), headline }).headline;
  assert.deepEqual([h("total")?.value, h("average")?.value, h("low")?.value, h("peak")?.label], [100, 25, 5, "Assembly hall"]);
  assert.ok(Math.abs(h("change")!.value - ((5 - 46) / 46) * 100) < 1e-9);
  const d = points(PLACES, { type: "bar", x: "Site", series: col("Now"), pins: [{ at: "Test cell", text: "Opened in May" }, { at: "Moon", text: "Not yet" }] });
  assert.deepEqual(d.pins, [{ row: 3, series: 0, text: "Opened in May" }]);
  assert.ok(d.notes.some((n) => n.includes("Moon") && n.includes("Not yet")), "a pin with nowhere to stand is still read");
  assert.match(sayChart(d), /At Test cell: Opened in May/);
});

test("days are read as people write them, and a whole month ends when the next begins", () => {
  const day = (s: string, end = false) => { const r = readDay(s, end); return r ? sayDay(r.value) : r; };
  assert.deepEqual(["2027-03-14", "14 Mar 2027", "March 2027", "Q3 2027", "2027"].map((s) => day(s)), ["14 Mar 2027", "14 Mar 2027", "1 Mar 2027", "1 Jul 2027", "1 Jan 2027"]);
  assert.deepEqual(["2027-02", "Q4 2027", "2027"].map((s) => day(s, true)), ["1 Mar 2027", "1 Jan 2028", "1 Jan 2028"]);
  assert.equal(day(""), null);
  assert.equal(day("soon"), undefined);
});

test("a timeline in minutes keeps one lane to a name, and a focus can follow one unit through it", () => {
  const rows: Rows = [["Person", "Start", "End", "Unit"], ["Ada", 0, 25, "Unit 1"], ["Ada", 25, 60, "Unit 2"], ["Bo", 10, 40, "Unit 1"], ["Bo", 45, 90, "Unit 3"]];
  const d = points(rows, { type: "timeline", x: "Person", series: col("Start", "End"), group: "Unit", unit: "min", focus: "Unit 1" });
  assert.deepEqual(d.series.map((s) => s.values), [[0, 25, 10, 45], [25, 60, 40, 90]]);
  const s = chartScene(d, { w: 600, h: 240 });
  const bars = s.shapes.filter((q) => q.cls === "chart-bar");
  assert.deepEqual(bars.map((q) => q.tone === 5), [true, false, true, false]);
  assert.equal(new Set(s.stops.map((q) => q.y)).size, 2, "two people, two lanes");
  assert.ok(s.words.some((w) => w.lines[0]!.endsWith(" min")));
  assert.match(sayChart(d), /Ada: 0 min to 25 min/);
});

test("a point is picked out by the name written on it", () => {
  const rows: Rows = [["Cost", "Earned", "State"], [10, 4, "Ohio"], [20, 9, "Utah"]];
  const d = points(rows, { type: "scatter", x: "Cost", series: col("Earned"), label: "State", focus: "Utah" });
  assert.equal(d.focus?.row, 1);
  assert.match(sayChart(d), /picked out is Utah/);
});

test("a thin end of a flow says its amount on its own line", () => {
  const rows: Rows = [["From", "To", "kW"], ["Sun", "Home", 900], ["Grid", "Home", 6], ["Battery", "Home", 4]];
  const s = chartScene(points(rows, { type: "sankey", x: "From", to: "To", series: col("kW") }), { w: 700, h: 120 });
  assert.ok(s.words.some((w) => w.lines[0] === "Battery  4 kW" || w.lines[0] === "Battery  4"), s.words.map((w) => w.lines[0]).join("|"));
});

test("a curve goes through its points and never above or below the two it runs between", () => {
  const at: Pt[] = [[0, 10], [10, 80], [20, 80], [30, 5], [40, 6], [60, 90]];
  const y = curveY(at);
  for (const [x, v] of at) assert.ok(Math.abs(y(x) - v) < 1e-6);
  for (let i = 1; i < at.length; i++)
    for (let t = 0; t <= 1; t += 0.05) {
      const v = y(at[i - 1]![0] + t * (at[i]![0] - at[i - 1]![0]));
      assert.ok(v >= Math.min(at[i - 1]![1], at[i]![1]) - 1e-6 && v <= Math.max(at[i - 1]![1], at[i]![1]) + 1e-6);
    }
  assert.match(curve(at), /^M0 10C/);
});

test("a running line lets one out as fast as its slowest step, and its units wait there", () => {
  const times = [3, 4, 9, 2, 5];
  const r = runLine(times, 400, 3);
  const out = r.leaves.at(-1)!;
  assert.ok(Math.abs(out[399]! - out[398]! - 9) < 1e-9, "the pace of the slowest");
  for (let k = 1; k < 400; k++)
    for (let i = 0; i < times.length; i++) {
      assert.ok(r.starts[i]![k]! >= r.leaves[i]![k - 1]! && r.leaves[i]![k]! >= r.starts[i]![k]! + times[i]!, "one at a time, for as long as it takes");
      if (i && k >= 3) assert.ok(r.joins[i]![k]! >= r.starts[i]![k - 3]!, "never more waiting than there is room for");
    }
  const waits = (i: number) => r.starts[i]![390]! - r.joins[i]![390]!;
  assert.ok(waits(2) > 9 && waits(3) === 0 && waits(4) === 0, "a queue before it, none after");
  const slowly = runLine(times, 400, 3, 12).leaves.at(-1)!;
  assert.ok(Math.abs(slowly[399]! - slowly[398]! - 12) < 1e-9, "asked for less often, it goes at that pace");
  const rows: Rows = [["Step", "Minutes"], ...times.map((t, i) => [`Step ${i + 1}`, t])];
  const d = points(rows, { type: "process", x: "Step", series: col("Minutes"), unit: "min" });
  assert.match(sayChart(d), /every 9 min.*slowest step is Step 3/);
  const s = chartScene(d, { w: 700, h: 320 });
  assert.match(s.says ?? "", /every 9 min: Step 3/);
  const shown = (t: number) => lineAt(s.run!, t).map((q) => q.d);
  assert.deepEqual(shown(s.run!.settled), shown(s.run!.settled + s.run!.every), "it goes round without a jump");
  assert.ok(!/NaN|undefined/.test(shown(20).join()) && shown(s.run!.settled)[3]!.split("M").length > 3);
});

test("a treemap's tiles are the amounts, and fill the card", () => {
  const v = [40, 25, 12, 8, 8, 5, 2];
  const t = tiles(v, 0, 0, 500, 300);
  t.forEach((q, i) => assert.ok(Math.abs((q.w * q.h) / (500 * 300) - v[i]! / 100) < 1e-6));
  assert.ok(t.every((q) => q.x >= -1e-6 && q.y >= -1e-6 && q.x + q.w <= 500.001 && q.y + q.h <= 300.001));
});

test("a flow that runs back on itself is left out and counted, not drawn for ever", () => {
  const s = chartScene(points([...FLOW, ["Homes", "Mill", 5]], { type: "sankey", x: "From", to: "To", series: col("Units") }), { w: 600, h: 300 });
  assert.equal(s.shapes.filter((q) => q.cls === "chart-flow").length, 4);
  assert.match(s.says ?? "", /1 flow runs back/);
});

test("a spec from outside is bounded: series by the kind, pins, and words", () => {
  const many = Array.from({ length: 90 }, (_, i) => ({ column: `C${i}` }));
  const raw = (o: object) => chartDocFrom({ table: "t", x: "X", series: many, ...o })!;
  assert.equal(raw({ type: "bar" }).series.length, 5);
  assert.equal(raw({ type: "contours" }).series.length, seriesMax("contours"));
  const d = raw({ type: "line", pins: Array.from({ length: 40 }, () => ({ at: "a", text: "x".repeat(900) })), headline: "best", focus: { a: 1 } });
  assert.ok(d.pins!.length === 6 && d.pins!.every((p) => p.text.length <= 90) && d.headline === undefined && d.focus === undefined);
});

test("a few values are held together in a wide card, and many take the room they need", () => {
  const years = (n: number): Rows => [["Year", "Units"], ...Array.from({ length: n }, (_, i): (string | number)[] => [`${2020 + i}`, 10 + i * 7])];
  const wide = { w: 1400, h: 700 };
  for (const type of ["bar", "area"] as const) {
    const five = chartScene(points(years(5), { type, x: "Year", series: col("Units") }), wide);
    const last = Math.max(...five.stops.map((s) => s.x));
    assert.ok(last < 760, `${type}: five values run to ${last} of 1400`);
    assert.equal(five.w, 1400, "the drawing still knows the card it is in, so the pointer finds its points");
    const many = chartScene(points(years(40), { type, x: "Year", series: col("Units") }), wide);
    assert.ok(Math.max(...many.stops.map((s) => s.x)) > 1000, `${type}: forty values are squeezed`);
  }
  const small = chartCard(points(years(4), { type: "bar", x: "Year", series: col("Units") }));
  const large = chartCard(points(years(30), { type: "bar", x: "Year", series: col("Units") }));
  assert.ok(small.w <= 360 && large.w > 900 && large.w <= 1200, `${small.w} and ${large.w}`);
});

test("a line on its own has a shade that is gone at zero, on either side of it", () => {
  const rows: Rows = [["Hour", "Net"], ["0:00", 30], ["1:00", 60], ["2:00", -20], ["3:00", -50], ["4:00", 10]];
  for (const status of [undefined, "projected", "simulated"] as const) {
    const s = chartScene(points(rows, { type: "area", x: "Hour", series: [{ column: "Net", ...(status ? { status } : {}) }] }), { w: 500, h: 300 });
    const shade = s.shapes.filter((q) => q.cls === "chart-fill");
    assert.equal(shade.length, status ? 2 : 1);
    for (const q of shade) {
      const g = s.fills![q.fill!]!;
      assert.ok(g.stops[0]!.opacity > 0.1 && g.stops.at(-1)!.opacity > 0.1 && g.stops.some((t) => t.opacity === 0), "strong at both ends, gone at zero");
    }
  }
});

test("bars that say their values have no axis; bars with no room to say them keep it", () => {
  const rows: Rows = [["Year", "Units"], ["2026", 8], ["2027", 26], ["2028", 61]];
  const said = chartScene(points(rows, { type: "bar", x: "Year", series: col("Units") }), { w: 460, h: 300 });
  assert.deepEqual(said.words.filter((w) => w.as === "tick").map((w) => w.lines[0]), ["2026", "2027", "2028"]);
  const many: Rows = [["Day", "Units"], ...Array.from({ length: 60 }, (_, i): (string | number)[] => [`d${i}`, 1000 + i])];
  assert.ok(chartScene(points(many, { type: "bar", x: "Day", series: col("Units") }), { w: 460, h: 300 }).words.some((w) => w.as === "tick" && w.anchor === "end"));
});

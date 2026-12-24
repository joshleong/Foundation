/**
 * A chart card on the client (panels/chartLayout.ts, tokens.css, state/cardClip.ts, shell/channelModel.ts): marks at the
 * right height from the right zero, labels that never run into each other, series told apart by anyone, day and night,
 * and a chart that goes on reading its own table when both are copied. The numbers are made up. What the cells mean is
 * apps/server/test/charts.test.ts; a cell edited in a browser is e2e/chart.spec.ts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chartData, type ChartDoc, type ChartPoints } from "@foundation/protocol";
import { chartLayout, nearestRow, niceTicks, textWidth } from "../src/panels/chartLayout.ts";
import { channelsFrom, isSheetChannel } from "../src/shell/channelModel.ts";
import { clipOf, pasteCards } from "../src/state/cardClip.ts";
import type { PanelMeta, TableMeta } from "../src/state/store.ts";

const cells = (rows: (string | number)[][]) => Object.fromEntries(rows.flatMap((r, y) => r.map((v, x) => [`${x},${y}`, v] as const)));
const points = (rows: (string | number)[][], spec: Omit<ChartDoc, "table">): ChartPoints => {
  const d = chartData({ table: "t", ...spec }, { name: "Sample", cells: cells(rows) });
  assert.ok(d.ok, d.ok ? "" : d.why);
  return d;
};
const YEARS = [["Year", "Hardware", "Service"], ["2026", "$10M", "$5M"], ["2027", "$20M", "$5M"], ["2028", "$40M", "$20M"]];
const box = { w: 520, h: 260 };
/** the two heights a bar's path runs between */
const span = (d: string) => {
  const ys = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2]));
  return [Math.max(...ys), Math.min(...ys)] as const;
};

test("bars stand on zero and their heights are in the ratio of their numbers", () => {
  const l = chartLayout(points(YEARS, { type: "bar", x: "Year", series: [{ column: "Hardware" }] }), box);
  const h = l.bars.map((b) => span(b.d)).map(([a, b]) => a - b);
  assert.equal(l.bars.length, 3);
  assert.ok(Math.abs(h[1] / h[0] - 2) < 0.02 && Math.abs(h[2] / h[0] - 4) < 0.03, h.join());
  assert.ok(l.bars.every((b) => Math.abs(span(b.d)[0] - (l.plot.y + l.plot.h)) < 0.02), "every foot on the axis");
  assert.ok(l.ticks[0].zero && l.ticks.at(-1)!.label === "$40M", l.ticks.map((t) => t.label).join());
  assert.deepEqual(l.marks.map((m) => m.text), ["$10M", "$20M", "$40M"], "one series says its values on its bars");
});

test("stacked parts add up to the whole, and a loss goes below zero", () => {
  const l = chartLayout(points(YEARS, { type: "stacked", x: "Year", series: [{ column: "Hardware" }, { column: "Service" }] }), box);
  const last = l.bars.filter((b) => b.i === 2).map((b) => span(b.d));
  const top = l.ticks.at(-1)!;
  const whole = (l.plot.y + l.plot.h - last[1][1]) / (l.plot.y + l.plot.h - top.y);
  assert.ok(Math.abs(whole - 60 / (top.label === "$60M" ? 60 : Number(/\d+/.exec(top.label)![0]))) < 0.02, `${whole} of ${top.label}`);
  assert.ok(last[1][0] < last[0][1], "a hair of the card between the parts");

  const loss = chartLayout(points([["Q", "Net"], ["Q1", "-4"], ["Q2", "8"]], { type: "bar", x: "Q", series: [{ column: "Net" }] }), box);
  const zero = loss.ticks.find((t) => t.zero)!.y;
  assert.ok(span(loss.bars[0].d)[0] > zero && Math.abs(span(loss.bars[0].d)[1] - zero) < 0.02);
  assert.ok(Math.abs(span(loss.bars[1].d)[0] - zero) < 0.02);
});

test("a gap stays a gap, and a line's axis leaves zero only when zero would flatten it", () => {
  const rows = [["Hour", "Load"], ["0:00", "900 MW"], ["1:00", ""], ["2:00", "940 MW"], ["3:00", "980 MW"]];
  const line = chartLayout(points(rows, { type: "line", x: "Hour", series: [{ column: "Load" }] }), box);
  assert.equal(line.lines[0].d.match(/M/g)!.length, 2, "two runs, not one line across the gap");
  assert.equal(line.lines[0].ys[1], null);
  assert.ok(!line.ticks.some((t) => t.zero));
  const area = chartLayout(points(rows, { type: "area", x: "Hour", series: [{ column: "Load" }] }), box);
  assert.ok(area.ticks[0].zero, "an area is an amount: it stands on zero");
});

test("no label touches its neighbour or leaves the chart, from 220 px to 1200", () => {
  const hours = [["Hour", "Load"], ...Array.from({ length: 24 }, (_, h) => [`${h}:00`, `${1000 + h * 40} MW`])];
  const names = [["Site", "Yield"], ...["North assembly hall", "Harbour line two", "Test cell", "Winding shop", "Pilot plant"].map((n, i) => [n, `${80 + i}%`])];
  for (const w of [220, 300, 420, 560, 800, 1200])
    for (const [rows, type, x, column] of [[hours, "line", "Hour", "Load"], [hours, "bar", "Hour", "Load"], [names, "bar", "Site", "Yield"], [YEARS, "bar", "Year", "Hardware"]] as const) {
      const l = chartLayout(points(rows as (string | number)[][], { type, x, series: [{ column }] }), { w, h: w * 0.6 });
      const at = l.xLabels.map((t) => {
        const width = Math.max(...t.lines.map((s) => textWidth(s, l.font)));
        const left = t.anchor === "start" ? t.x : t.anchor === "end" ? t.x - width : t.x - width / 2;
        return [left, left + width] as const;
      });
      const where = `${type} of ${column} at ${w}`;
      assert.ok(at.length >= 1, where);
      at.forEach(([a, b], i) => {
        assert.ok(a >= -0.5 && b <= w + 0.5, `${where}: label ${i} inside`);
        if (i) assert.ok(a > at[i - 1][1], `${where}: ${l.xLabels[i - 1].lines} meets ${l.xLabels[i].lines}`);
      });
      assert.ok(l.ticks.length >= 2 && l.ticks.length <= 9, `${where}: ${l.ticks.length} ticks`);
      assert.ok(l.font >= 11, "never under 11 px");
      assert.ok(l.marks.every((m) => m.y > 0), `${where}: a value over the top`);
    }
});

test("a small bar chart still names every year it can", () => {
  const four = [["Year", "Total"], ["2026", "$8M"], ["2027", "$26M"], ["2028", "$61M"], ["2029", "$96M"]];
  const l = chartLayout(points(four, { type: "bar", x: "Year", series: [{ column: "Total" }] }), { w: 208, h: 130 });
  assert.deepEqual(l.xLabels.map((t) => t.lines[0]), ["2026", "2027", "2028", "2029"]);
});

test("hours are named at parts of the day, and the nearest row is found from anywhere", () => {
  const l = chartLayout(points([["Hour", "Load"], ...Array.from({ length: 24 }, (_, h) => [`${h}:00`, 100 + h])], { type: "line", x: "Hour", series: [{ column: "Load" }] }), box);
  const named = l.xLabels.map((t) => Number(t.lines[0].split(":")[0]));
  const step = named[1] - named[0];
  assert.ok([2, 3, 4, 6].includes(step) && named.every((h, i) => h === i * step), named.join());
  assert.equal(nearestRow(l.xs, -50), 0);
  assert.equal(nearestRow(l.xs, l.xs[7] + 1), 7);
  assert.equal(nearestRow(l.xs, 9999), 23);
  assert.deepEqual(niceTicks(0, 37, 4), [0, 10, 20, 30, 40]);
  assert.deepEqual(niceTicks(0, 0.3, 3), [0, 0.1, 0.2, 0.3]);
});

// ---------- the palette ----------
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255)) as Rgb;
const luminance = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(rgb(a)), luminance(rgb(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const oklab = ([r, g, b]: Rgb): Rgb => {
  const [l, m, s] = [0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b].map((v) => Math.cbrt(Math.max(0, v)));
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
/** Machado, Oliveira and Fernandes 2009, full severity */
const SEES: Record<string, number[][]> = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
};
const seen = (c: Rgb, m?: number[][]): Rgb => (m ? (m.map((r) => Math.min(1, Math.max(0, r[0] * c[0] + r[1] * c[1] + r[2] * c[2]))) as Rgb) : c);
const apart = (a: string, b: string, m?: number[][]) => {
  const [p, q] = [oklab(seen(rgb(a), m)), oklab(seen(rgb(b), m))];
  return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

test("a chart's colours are told apart by anyone, stand on a card day and night, and are nobody else's", () => {
  const css = readFileSync(new URL("../../../packages/ui/src/tokens.css", import.meta.url), "utf8");
  const pair = (name: string) => {
    const m = new RegExp(`--${name}:\\s*color-mix\\(\\s*in srgb,\\s*(#[0-9a-f]{6}) calc\\(var\\(--night(?:-hard)?\\) \\* 100%\\),\\s*(#[0-9a-f]{6})`, "i").exec(css);
    assert.ok(m, `--${name} is a night and a day colour`);
    return { night: m[1], day: m[2] };
  };
  const chart = [1, 2, 3, 4, 5].map((n) => pair(`chart-${n}`));
  const raise = pair("color-raise");
  const violets = [pair("viz-4"), pair("viz-8")];
  for (const room of ["day", "night"] as const) {
    chart.forEach((c, i) => {
      assert.ok(ratio(c[room], raise[room]) >= 3, `${room}: --chart-${i + 1} is ${ratio(c[room], raise[room]).toFixed(2)}:1 on a card`);
      assert.ok(violets.every((v) => apart(c[room], v[room]) >= 8), `${room}: --chart-${i + 1} is not an agent's violet`);
      for (let k = i + 1; k < chart.length; k++) {
        const o = chart[k];
        assert.ok(apart(c[room], o[room]) >= 15, `${room}: ${i + 1} and ${k + 1}`);
        for (const [who, m] of Object.entries(SEES)) assert.ok(apart(c[room], o[room], m) >= 8, `${room}, ${who}: ${i + 1} and ${k + 1} are ${apart(c[room], o[room], m).toFixed(1)} apart`);
      }
    });
  }
});

// ---------- a card among cards ----------
const chart = { id: "pnl_c", sectionId: "s", name: "Revenue doubles", panel: "chart", x: 0, y: 0, w: 560, h: 360, ports: [], bornAt: 1, chart: { type: "bar", table: "table_1", x: "Year", series: [{ column: "Total" }] } } as unknown as PanelMeta;
const table = { id: "table_1", sectionId: "s", name: "Revenue", x: 0, y: 0, cols: 2, rows: 4, bornAt: 1 } as unknown as TableMeta;
const clip = (o: Parameters<typeof clipOf>[0], c?: Record<string, string>) => {
  const r = clipOf(o, c);
  assert.ok("clip" in r);
  return r.clip;
};

test("a chart copied with its table reads the copy; copied alone it goes on reading the same table", () => {
  let k = 0;
  const env = { round: 1, now: 5, id: (p: string) => `${p}_n${++k}`, tableNames: ["Revenue"] };
  const both = pasteCards([clip(chart), clip(table, { "0,0": "Year" })], { sectionId: "s" }, env);
  assert.equal((both[0].card as PanelMeta).chart!.table, both[1].card.id);
  assert.notEqual(both[1].card.id, "table_1");
  const [alone] = pasteCards([clip(chart)], { sectionId: "s" }, env);
  assert.equal((alone.card as PanelMeta).chart!.table, "table_1");
  assert.equal(chart.chart!.table, "table_1", "the original is untouched");
});

test("the table's line to its chart is a channel of the sheet's, and there is none to a table that left", () => {
  const src = (kind: "table" | undefined) => ({ links: [], maps: [], charts: [{ id: "c", table: "t" }, { id: "none", table: null }], tableDeps: [], objectDeps: [], kindOf: () => kind });
  assert.deepEqual(channelsFrom(src("table")).map((c) => [c.id, c.from, c.to, c.how]), [["chart:c", "t", "c", "chart"]]);
  assert.ok(isSheetChannel("chart:c"));
  assert.deepEqual(channelsFrom(src(undefined)), []);
});

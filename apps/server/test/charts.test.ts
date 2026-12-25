/**
 * Charts (2026-12-22): a table drawn as a graph (packages/protocol/src/charts.ts) and the tools that make one
 * (apps/server/src/charttools.ts). Sample data only.
 *
 *  - numbers as people write them, and what isn't one; a chart's data from a table's cells, or the sentence saying
 *    why it can't be drawn; the axis and the chart in words;
 *  - add_chart and set_chart: by name or id, refused in words, once per request_id, never for a viewer;
 *  - read_board and read_card say what a chart shows; a malformed spec costs only its own card;
 *  - the chart reads the document it is given: the past's table for the past, its formulas computed there;
 *  - a kept grid carries it, reading the new grid's own table.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-charts-"));
process.env.FOUNDATION_STARTER_DIR = "";

const { closeBoards, createBoardRow, editBoard, getBoard } = await import("../src/boards.ts");
const { upsertUser } = await import("../src/auth.ts");
const { runTool } = await import("../src/tools.ts");
const { run: runSql } = await import("../src/db.ts");
const P = await import("@foundation/protocol");
const { boardMaps, chartCells, chartData, chartDocFrom, chartOf, keepGrid, layKeptGrid, parseKeptGrid, readNumber, sayAxis, sayChart, sayTicks, setTableCells, tableCellMap } = P;
type ChartDoc = import("@foundation/protocol").ChartDoc;
type ChartPoints = import("@foundation/protocol").ChartPoints;
type PanelDoc = import("@foundation/protocol").PanelDoc;
type ToolCtx = import("../src/tools.ts").ToolCtx;

after(() => closeBoards());

/** rows as cells, the header row first */
const cellsOf = (rows: (string | number)[][]) => Object.fromEntries(rows.flatMap((r, y) => r.map((v, x) => [`${x},${y}`, v] as const)));
const table = (rows: (string | number)[][]) => ({ name: "Sample", cells: cellsOf(rows) });
const spec = (o: Partial<ChartDoc>): ChartDoc => ({ type: "bar", table: "t", x: "Year", series: [{ column: "Revenue" }], ...o });
const drawn = (d: ReturnType<typeof chartData>): ChartPoints => (assert.ok(d.ok, d.ok ? "" : d.why), d);
const why = (d: ReturnType<typeof chartData>) => (d.ok ? "(drawn)" : d.why);

// ---------- numbers ----------

test("a cell's number is read as people write it", () => {
  const is = (cell: string | number, value: number, unit = "") => assert.deepEqual(readNumber(cell), { value, unit }, String(cell));
  is(1250000, 1250000);
  is("1250000", 1250000);
  is("1,250,000", 1250000);
  is("$1,250,000", 1250000, "$");
  is("$ 1,250.50", 1250.5, "$");
  is("$1.2M", 1.2e6, "$");
  is("$1.5bn", 1.5e9, "$");
  is("1.2 million", 1.2e6);
  is("12k", 12000);
  is("USD 40", 40, "$");
  is("40 EUR", 40, "€");
  is("-5", -5);
  is("−5", -5);
  is("-$40", -40, "$");
  is("$-40", -40, "$");
  is("(1,200)", -1200);
  is("($1,200)", -1200, "$");
  is("12.5%", 12.5, "%");
  is("3.2 MW", 3.2, "MW");
  is("3.2MW", 3.2, "MW");
  is(".5", 0.5);
  is("1e3", 1000);
  is("$45/MWh", 45, "$/MWh");
  is("5 m", 5, "m");
  is("3 M", 3, "M");
  is("21 °C", 21, "°C");
  assert.deepEqual(readNumber("300K", "K"), { value: 300, unit: "K" }, "on a chart in K it is kelvin");
});

test("an empty or unknown cell is a gap, and words are not a number", () => {
  for (const s of ["", "  ", "—", "-", "n/a", "N/A", "TBD", null, undefined]) assert.equal(readNumber(s), null, String(s));
  for (const s of ["about 5", "5 of 10", "~5", "12 (est.)", "2026-01-05", "10:30", "1.250.000,00", "1,5", "#REF", "=SUM(A1)", "Q3", "$5%", "1/2", NaN, Infinity]) assert.equal(readNumber(s as string), undefined, String(s));
});

// ---------- a table as points ----------

test("columns are found by header, whatever their order or case, and rows are in the table's order", () => {
  const d = drawn(chartData(spec({ series: [{ column: "cost" }, { column: "Revenue", status: "projected" }] }), table([["Year", "Note", "Revenue", "Cost"], ["2026", "a", "$1,250,000", "$900,000"], ["2027", "b", "$2,500,000", "$1.6M"]])));
  assert.deepEqual(d.x, { name: "Year", labels: ["2026", "2027"], at: [2026, 2027] });
  assert.deepEqual(d.series, [
    { name: "Cost", values: [900000, 1600000] },
    { name: "Revenue", status: "projected", values: [1250000, 2500000] },
  ]);
  assert.equal(d.unit, "$");
  assert.deepEqual(d.notes, []);
});

test("rows says how many rows are data, so a total is left out; without it the chart says it drew one", () => {
  const rows = [["Year", "Revenue"], ["2026", "10"], ["2027", "20"], ["Total", "30"]];
  assert.deepEqual(drawn(chartData(spec({ rows: 2 }), table(rows))).series[0]!.values, [10, 20]);
  const all = drawn(chartData(spec({}), table(rows)));
  assert.deepEqual(all.series[0]!.values, [10, 20, 30]);
  assert.match(all.notes[0]!, /last row is “Total”/);
});

test("a gap stays a gap, a word is left out and named, and blank rows are not rows", () => {
  const d = drawn(chartData(spec({}), table([["Year", "Revenue"], ["2026", "10"], ["2027", "—"], ["2028", "about 5"], ["", ""], ["2029", "40"]])));
  assert.deepEqual(d.x.labels, ["2026", "2027", "2028", "2029"]);
  assert.deepEqual(d.series[0]!.values, [10, null, null, 40]);
  assert.equal(d.notes.length, 1);
  assert.match(d.notes[0]!, /1 cell is not a number and left out: “about 5” in Revenue, 2028/);
});

test("units: the spec's names bare numbers, kW becomes MW, and two measures are refused rather than drawn as one", () => {
  const m = drawn(chartData(spec({ unit: "$M" }), table([["Year", "Revenue"], ["2026", "1.5"], ["2027", "$3,000,000"]])));
  assert.equal(m.unit, "$");
  assert.deepEqual(m.series[0]!.values, [1.5e6, 3e6]);
  const p = drawn(chartData(spec({}), table([["Year", "Revenue"], ["2026", "2 MW"], ["2027", "500 kW"]])));
  assert.equal(p.unit, "MW");
  assert.deepEqual(p.series[0]!.values, [2, 0.5]);
  assert.match(why(chartData(spec({}), table([["Year", "Revenue"], ["2026", "2 MW"], ["2027", "$5"]]))), /“Revenue” mixes MW and \$/);
  assert.match(why(chartData(spec({ series: [{ column: "Revenue" }, { column: "Margin" }] }), table([["Year", "Revenue", "Margin"], ["2026", "$5", "12%"]]))), /“Revenue” is in \$ and “Margin” is in %/);
  assert.match(why(chartData(spec({ unit: "MW" }), table([["Year", "Revenue"], ["2026", "$5"]]))), /“Revenue” is in \$ and this chart is in MW/);
});

test("what can't be drawn is said in a plain sentence", () => {
  const t = table([["Year", "Revenue", "Note"], ["2026", "10", "good"]]);
  assert.equal(why(chartData(spec({ x: "Month" }), t)), "The table has no column named “Month”. Its columns are “Year”, “Revenue”, “Note”.");
  assert.equal(why(chartData(spec({ series: [{ column: "Note" }] }), t)), "“Note” holds no numbers.");
  assert.match(why(chartData(spec({}), null)), /not on this grid/);
  assert.match(why(chartData(spec({ table: null }), null)), /reads no table yet/);
  assert.match(why(chartData(spec({}), table([["Year", "Revenue"]]))), /no rows under its header yet/);
  assert.match(why(chartData(spec({}), table([["Year", "Revenue"], ["2026", ""]]))), /“Revenue” is empty/);
  const long = table([["Year", "Revenue"], ...Array.from({ length: 300 }, (_, i) => [String(i), i])]);
  assert.match(why(chartData(spec({}), long)), /at most 200 rows.*draw it as a line/);
  assert.equal(drawn(chartData(spec({ type: "line" }), long)).x.labels.length, 300);
});

test("hours, days and numbers stand at their real distances; names and a column that goes back do not", () => {
  const at = (xs: string[]) => drawn(chartData(spec({}), table([["Year", "Revenue"], ...xs.map((x) => [x, 1])]))).x.at;
  assert.deepEqual(at(["0:00", "06:00", "18:30", "24:00"]), [0, 360, 1110, 1440]);
  assert.deepEqual(at(["2020", "2025", "2030"]), [2020, 2025, 2030]);
  const days = at(["2026-01-01", "2026-01-02", "2026-02-01"])!;
  assert.equal(days[2]! - days[1]!, 30 * (days[1]! - days[0]!));
  assert.equal(at(["Q1", "Q2"]), null);
  assert.equal(at(["22:00", "23:00", "0:00"]), null);
});

test("a cell shown as a percent or as money is read as what the person sees", () => {
  assert.deepEqual(chartCells({ "1,1": "0.125", "1,2": 5, "1,3": "x" }, { "1,1": { num: "percent" }, "1,2": { num: "currency" }, "1,3": { num: "percent" } }), { "1,1": "12.5%", "1,2": "$5", "1,3": "x" });
});

test("axis labels are one style, and a measure's name stands over the axis", () => {
  assert.deepEqual(sayTicks([0, 40e6, 80e6, 120e6], "$"), ["$0", "$40M", "$80M", "$120M"]);
  assert.deepEqual(sayTicks([0, 0.5e6, 1e6, 1.5e6], "$"), ["$0", "$0.5M", "$1.0M", "$1.5M"]);
  assert.deepEqual(sayTicks([0, 5000, 10000], "MW"), ["0", "5,000", "10,000"]);
  assert.deepEqual(sayTicks([-5, 0, 5], "%"), ["−5%", "0%", "5%"]);
  assert.deepEqual(sayTicks([0, 0.25, 0.5], ""), ["0", "0.25", "0.50"]);
  assert.equal(sayAxis({ unit: "MW", axis: "Demand" }), "Demand, MW");
  assert.equal(sayAxis({ unit: "$", axis: "Revenue" }), "Revenue");
  assert.equal(sayAxis({ unit: "MW" }), "MW");
});

test("a chart in words: its kind, its rows, each series' range and where it falls, and what it is", () => {
  const d = chartData(spec({ type: "line", x: "Hour", series: [{ column: "Load" }, { column: "Net", status: "simulated" }] }), table([["Hour", "Load", "Net"], ["0:00", "4,200 MW", "4,200 MW"], ["12:00", "6,000 MW", "—"], ["18:00", "9,800 MW", "7,100 MW"]]));
  assert.equal(sayChart(d), "A line chart by Hour, 3 points from 0:00 to 18:00. Load: min 4,200 MW at 0:00, max 9,800 MW at 18:00. Net (simulated): min 4,200 MW at 0:00, max 7,100 MW at 18:00, 1 gap.");
  assert.equal(sayChart({ ok: false, code: "no-table", why: "The table this chart reads is not on this grid." }), "Not drawn: The table this chart reads is not on this grid.");
});

test("a spec is read as untrusted: bounded, defaulted, and null when it can't be a chart", () => {
  assert.deepEqual(chartDocFrom({ type: "pie", table: "tbl_1", x: " Year ", series: ["Revenue", { column: "Cost", status: "guessed" }, { column: "revenue" }, 7], unit: "$", rows: -2, extra: "<script>" }), { type: "bar", table: "tbl_1", x: "Year", series: [{ column: "Revenue" }, { column: "Cost" }], unit: "$" });
  assert.equal(chartDocFrom({ x: "Year", series: ["a"], table: "../../etc" })!.table, null);
  assert.equal(chartDocFrom({ x: "Year", series: ["a", "b", "c", "d", "e", "f", "g"] })!.series.length, 5);
  for (const bad of [null, 3, "x", [], {}, { x: "Year" }, { x: "Year", series: [] }, { x: 4, series: ["a"] }, { x: "Year", series: "Revenue" }]) assert.equal(chartDocFrom(bad), null, JSON.stringify(bad));
});

// ---------- the tools ----------

const ada = upsertUser("ada@example.com", "Ada Lovelace");
const vera = upsertUser("vera@example.com", "Vera Viewer");
runSql("update users set role = 'viewer' where id = ?", vera.id);
const agent = (boardId: string, userId = ada.id): ToolCtx => ({ boardId, actor: "Tern", as: "Tern", userId, door: "mcp" });
const newBoard = (): ToolCtx => agent(createBoardRow("Charts"));
const call = async <T,>(ctx: ToolCtx, name: string, input: Record<string, unknown>) => (await runTool(ctx, name, input)) as T;
const cards = (ctx: ToolCtx) => [...boardMaps(getBoard(ctx.boardId).doc).objects.values()];
const charts = (ctx: ToolCtx) => cards(ctx).filter((o): o is PanelDoc => o.kind === "panel" && o.panel === "chart");
type Made = { id: string; section: string; chart: ChartDoc; shows: string };
const REVENUE = { section: "Data", name: "Revenue plan", columns: ["Year", "Revenue", "Cost"], rows: [["2026", "$10,000,000", 8000000], ["2027", "$40,000,000", 20000000], ["2028", "$120,000,000", "=C2+C3"]] };

test("add_chart draws a table by its name, says what it shows, and read_board and read_card say the same", async () => {
  const ctx = newBoard();
  const t = await call<{ id: string }>(ctx, "add_table", REVENUE);
  const made = await call<Made>(ctx, "add_chart", { section: "Data", name: "Revenue passes cost in 2027", table: "revenue plan", type: "bar", x: "Year", series: ["Revenue", { column: "Cost", status: "projected" }], axis: "Per year" });
  assert.deepEqual(made.chart, { type: "bar", table: t.id, x: "Year", series: [{ column: "Revenue" }, { column: "Cost", status: "projected" }], axis: "Per year" });
  assert.match(made.shows, /Reads the table “Revenue plan”/);
  assert.match(made.shows, /Revenue: min \$10,000,000 at 2026, max \$120,000,000 at 2028\./);
  const card = charts(ctx)[0]!;
  assert.equal(card.id, made.id);
  assert.equal(card.createdBy, "Tern");
  assert.deepEqual(card.ports, []);
  assert.ok(card.w === 300 && card.h > 200 && card.h < 320, `two years take a small card, not ${card.w} by ${card.h}`);
  const board = await call<string>(ctx, "read_board", {});
  assert.match(board, /- chart "Revenue passes cost in 2027"[^\n]*\n {2}Reads the table “Revenue plan”[^\n]*max \$120,000,000 at 2028/);
  const read = await call<{ shows: string }>(ctx, "read_card", { id: made.id });
  assert.equal(read.shows, made.shows);
  // an edited cell is what it shows next
  editBoard(ctx.boardId, "agent", (doc) => tableCellMap(doc, t.id).set("1,3", "$90,000,000"));
  assert.match((await call<{ shows: string }>(ctx, "read_card", { id: made.id })).shows, /max \$90,000,000 at 2028/);
});

test("a formula is drawn as what it comes to", async () => {
  const ctx = newBoard();
  const t = await call<{ id: string }>(ctx, "add_table", { name: "Sums", columns: ["Year", "Units", "Double"], rows: [["2026", 3, "=B2*2"], ["2027", 5, "=B3*2"]] });
  const made = await call<Made>(ctx, "add_chart", { name: "Twice the units", table: t.id, type: "line", x: "Year", series: ["Double"] });
  assert.match(made.shows, /Double: min 6 at 2026, max 10 at 2027/);
});

test("add_chart refuses in words what the table can't answer, and makes nothing", async () => {
  const ctx = newBoard();
  await call(ctx, "add_table", REVENUE);
  const chart = { name: "x", table: "Revenue plan", type: "bar", x: "Year", series: ["Revenue"] };
  await assert.rejects(call(ctx, "add_chart", { ...chart, x: "Month" }), /no column named “Month”. Its columns are “Year”, “Revenue”, “Cost”/);
  await assert.rejects(call(ctx, "add_chart", { ...chart, table: "Costs" }), /No table “Costs” on this grid. Its tables: “Revenue plan”/);
  await assert.rejects(call(ctx, "add_chart", { ...chart, unit: "MW" }), /is in \$ and this chart is in MW/);
  await assert.rejects(call(ctx, "add_chart", { ...chart, series: ["a", "b", "c", "d", "e", "f"] }), /invalid input/);
  await call(ctx, "add_table", { name: "Revenue plan", columns: ["Year"] });
  await assert.rejects(call(ctx, "add_chart", chart), /2 tables are named “Revenue plan”: say which by id/);
  assert.equal(charts(ctx).length, 0);
  // a table with its columns and no rows yet can be charted: it fills in when the rows come
  await call(ctx, "add_table", { name: "Later", columns: ["Year", "Revenue"] });
  assert.match((await call<Made>(ctx, "add_chart", { ...chart, table: "Later" })).shows, /Not drawn: The table “Later” has no rows/);
});

test("set_chart changes what it is told and keeps the rest", async () => {
  const ctx = newBoard();
  await call(ctx, "add_table", REVENUE);
  const { id } = await call<Made>(ctx, "add_chart", { name: "Plan", table: "Revenue plan", type: "bar", x: "Year", series: ["Revenue", "Cost"], status: "projected", rows: 2 });
  const tall = charts(ctx)[0]!.h;
  const line = await call<Made>(ctx, "set_chart", { card: id, type: "line", name: "The plan", w: 900 });
  assert.deepEqual(line.chart, { type: "line", table: charts(ctx)[0]!.chart!.table, x: "Year", series: [{ column: "Revenue", status: "projected" }, { column: "Cost", status: "projected" }], rows: 2 });
  assert.deepEqual([charts(ctx)[0]!.name, charts(ctx)[0]!.w, charts(ctx)[0]!.h], ["The plan", 900, tall]);
  const plain = await call<Made>(ctx, "set_chart", { card: id, status: "none", rows: 0 });
  assert.deepEqual([plain.chart.series, plain.chart.rows], [[{ column: "Revenue" }, { column: "Cost" }], undefined]);
  await assert.rejects(call(ctx, "set_chart", { card: id, series: ["Nope"] }), /no column named “Nope”/);
  await assert.rejects(call(ctx, "set_chart", { card: "pnl_missing", type: "line" }), /No chart pnl_missing/);
  assert.equal(charts(ctx)[0]!.chart!.series.length, 2, "a refused change changes nothing");
});

test("the same request_id draws one chart, and a viewer draws none", async () => {
  const ctx = newBoard();
  await call(ctx, "add_table", REVENUE);
  const input = { name: "Once", table: "Revenue plan", type: "bar", x: "Year", series: ["Revenue"], request_id: "chart-once" };
  const a = await call<Made>(ctx, "add_chart", input);
  const b = await call<Made>(ctx, "add_chart", input);
  assert.equal(a.id, b.id);
  assert.equal(charts(ctx).length, 1);
  await assert.rejects(call(agent(ctx.boardId, vera.id), "add_chart", { ...input, request_id: "chart-viewer" }), /View only/);
  await assert.rejects(call(agent(ctx.boardId, vera.id), "set_chart", { card: a.id, type: "line" }), /View only/);
  assert.equal(charts(ctx)[0]!.chart!.type, "bar");
});

test("a chart asked for far larger than its numbers fill is made, and the agent is told", async () => {
  const ctx = newBoard();
  await call(ctx, "add_table", REVENUE);
  const ask = { name: "Wide", table: "Revenue plan", type: "bar", x: "Year", series: ["Revenue"] };
  const wide = await call<Made & { fits?: string }>(ctx, "add_chart", { ...ask, w: 1400, h: 700 });
  assert.match(wide.fits ?? "", /fill about 300 by/);
  assert.equal(charts(ctx)[0]!.w, 1400);
  assert.equal((await call<Made & { fits?: string }>(ctx, "add_chart", { ...ask, name: "Fitted" })).fits, undefined);
});

test("a malformed spec costs only its own card", async () => {
  const ctx = newBoard();
  await call(ctx, "add_table", REVENUE);
  const { id } = await call<Made>(ctx, "add_chart", { name: "Good", table: "Revenue plan", type: "bar", x: "Year", series: ["Revenue"] });
  const good = charts(ctx).find((c) => c.id === id)!;
  editBoard(ctx.boardId, "agent", (doc) => {
    const m = boardMaps(doc);
    for (const [i, chart] of [null, "x", { x: {}, series: [{}] }, { x: "Year", series: ["Revenue"], table: 12 }, { x: "__proto__", series: ["constructor"], table: good.chart!.table }].entries()) m.objects.set(`pnl_bad${i}`, { ...good, id: `pnl_bad${i}`, name: `Bad ${i}`, chart: chart as never });
  });
  const board = await call<string>(ctx, "read_board", {});
  assert.match(board, /"Good"[^\n]*\n[^\n]*max \$120,000,000/);
  assert.equal(board.match(/This chart’s settings can’t be read/g)?.length, 3);
  assert.match(board, /reads no table yet/);
  assert.match((await call<{ shows: string }>(ctx, "read_card", { id: "pnl_bad4" })).shows, /no column named “__proto__”/);
});

test("copied, a chart keeps reading its table; sent to another grid without it, it says so", async () => {
  const ctx = newBoard();
  const other = newBoard();
  await call(ctx, "add_table", REVENUE);
  const { id, chart } = await call<Made>(ctx, "add_chart", { name: "Plan", table: "Revenue plan", type: "bar", x: "Year", series: ["Revenue"] });
  await call(ctx, "copy_card", { id });
  assert.deepEqual(charts(ctx).map((c) => c.chart), [chart, chart]);
  await call({ ...ctx, person: true, door: "http" }, "send_to_board", { id, to_board: other.boardId });
  assert.match(((await call(other, "read_card", { id })) as { shows: string }).shows, /The table this chart reads is not on this grid/);
});

// ---------- the past, and a kept grid ----------

test("a chart in the grid as it was reads that document's table, formulas and all, not today's", async () => {
  const ctx = newBoard();
  const t = await call<{ id: string }>(ctx, "add_table", REVENUE);
  await call(ctx, "add_chart", { name: "Plan", table: t.id, type: "line", x: "Year", series: ["Revenue", "Cost"] });
  const past = new Y.Doc();
  Y.applyUpdate(past, Y.encodeStateAsUpdate(getBoard(ctx.boardId).doc));
  editBoard(ctx.boardId, "agent", (doc) => setTableCells(doc, t.id, cellsOf([["Year", "Revenue", "Cost"], ["2026", "$1", "1"], ["2027", "$2", "=C2*5"]]) as Record<string, string>));
  const values = (doc: Y.Doc) => drawn(chartOf(doc, charts(ctx)[0]!).data).series.map((s) => s.values);
  assert.deepEqual(values(past), [[10e6, 40e6, 120e6], [8e6, 20e6, 28e6]]);
  assert.deepEqual(values(getBoard(ctx.boardId).doc), [[1, 2], [1, 5]]);
  past.destroy();
});

test("a kept grid carries a chart, reading the new grid's own table; one without its table reads none", async () => {
  const ctx = newBoard();
  const t = await call<{ id: string }>(ctx, "add_table", REVENUE);
  await call(ctx, "add_chart", { name: "Plan", table: t.id, type: "area", x: "Year", series: [{ column: "Revenue", status: "simulated" }], unit: "$", axis: "Revenue", rows: 2 });
  const file = JSON.parse(JSON.stringify(keepGrid(getBoard(ctx.boardId).doc, { name: "Charts", builtBy: [] })));
  assert.deepEqual(file.left, {});
  // what a file adds to the spec doesn't come through
  const inFile = file.cards.find((c: { panel?: string }) => c.panel === "chart");
  inFile.chart.token = "secret";
  file.cards.push({ ...inFile, id: "pnl_orphan", chart: { ...inFile.chart, table: "tbl_gone" } }, { ...inFile, id: "pnl_broken", chart: { x: 1 } });
  const { grid, dropped } = parseKeptGrid(file);
  assert.equal(dropped, 1, "a malformed chart costs itself");
  const doc = new Y.Doc();
  let n = 0;
  const ids = doc.transact(() => layKeptGrid(doc, grid, (p) => `${p}_new${++n}`));
  const laid = [...boardMaps(doc).objects.values()].filter((o): o is PanelDoc => o.kind === "panel");
  assert.deepEqual(laid.find((c) => c.id === ids.get(inFile.id))!.chart, { type: "area", table: ids.get(t.id), x: "Year", series: [{ column: "Revenue", status: "simulated" }], unit: "$", axis: "Revenue", rows: 2 });
  assert.notEqual(ids.get(t.id), t.id);
  assert.deepEqual(drawn(chartOf(doc, laid[0]!).data).series[0]!.values, [10e6, 40e6]);
  assert.equal(laid.find((c) => c.id === ids.get("pnl_orphan"))!.chart!.table, null);
  doc.destroy();
});

test("a kind takes the series it can tell apart, and a change of kind is held to it too", async () => {
  const ctx = newBoard();
  const names = Array.from({ length: 8 }, (_, i) => `Day ${i + 1}`);
  await call(ctx, "add_table", { name: "Days", columns: ["Hour", ...names], rows: [["0:00", ...names.map((_, i) => String(i + 1))], ["1:00", ...names.map((_, i) => String(i + 3))]] });
  const made = (await call(ctx, "add_chart", { name: "Eight days", table: "Days", type: "contours", x: "Hour", series: names, focus: "Day 8", headline: "peak", pins: [{ at: "1:00", text: "The highest" }] })) as { id: string; shows: string };
  assert.match(made.shows, /family of lines.*Day 8: min 8.*picked out is Day 8.*At 1:00: The highest/s);
  await assert.rejects(call(ctx, "set_chart", { card: made.id, type: "ring", series: names }), /at most 1 column, and 8 were named/);
  await assert.rejects(call(ctx, "set_chart", { card: made.id, type: "bar" }), /at most 5 columns, and 8 were named/);
  const set = (await call(ctx, "set_chart", { card: made.id, type: "bar", series: ["Day 8"], focus: "", headline: "none", pins: [] })) as { chart: Record<string, unknown> };
  assert.ok(!("focus" in set.chart) && !("headline" in set.chart) && !("pins" in set.chart), JSON.stringify(set.chart));
});

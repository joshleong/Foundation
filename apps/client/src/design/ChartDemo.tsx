/** #/design: charts, from made-up tables through the same reading the card uses (protocol chartData). Sample data only. */

import type { CSSProperties } from "react";
import { chartData, type ChartDoc } from "@foundation/protocol";
import { ChartFace } from "../panels/ChartView";

const cells = (rows: (string | number)[][]) => Object.fromEntries(rows.flatMap((r, y) => r.map((v, x) => [`${x},${y}`, v] as const)));

const PLAN = cells([
  ["Year", "Hardware", "Service", "Software", "Total"],
  ["2026", "$8,000,000", "$1,500,000", "$500,000", "$10,000,000"],
  ["2027", "$26M", "$6M", "$3M", "$35M"],
  ["2028", "$61M", "$18M", "$11M", "$90M"],
  ["2029", "$96M", "$38M", "$28M", "$162M"],
  ["All years", "$191M", "$63.5M", "$42.5M", "$297M"],
]);
const load = (h: number) => Math.round((5200 + 2300 * Math.exp(-((h - 18.5) ** 2) / 14) + 1100 * Math.exp(-((h - 10) ** 2) / 20)) / 10) * 10;
const sun = (h: number) => Math.round(Math.max(0, 1900 * Math.sin(((h - 6) / 13) * Math.PI)) / 10) * 10 * (h > 6 && h < 19 ? 1 : 0);
const store = (h: number) => Math.round((620 * Math.exp(-((h - 12.5) ** 2) / 6) - 1000 * Math.exp(-((h - 19.5) ** 2) / 7)) / 10) * 10;
const DAY = cells([["Hour", "Load", "With solar", "With storage"], ...Array.from({ length: 24 }, (_, h) => [`${h}:00`, `${load(h)} MW`, `${load(h) - sun(h)} MW`, `${load(h) - sun(h) + store(h)} MW`])]);
const SITES = cells([["Site", "Yield"], ["North assembly hall", "96.2%"], ["Harbour line two", "91.4%"], ["Test cell", "n/a"], ["Winding shop", "88%"], ["Pilot plant", "about 80"]]);

const spec = (o: Partial<ChartDoc> & Pick<ChartDoc, "x" | "series">): ChartDoc => ({ type: "bar", table: "sample", ...o });
const face = (title: string, from: Record<string, string | number> | null, s: ChartDoc, w: number, h: number) => (
  <div data-chart-demo style={{ width: w, height: h, borderRadius: "var(--radius-card)", boxShadow: "0 0 0 1px var(--color-line)", overflow: "hidden", flex: "none" } as CSSProperties}>
    <ChartFace title={title} data={chartData(s, from && { name: "Sample", cells: from })} w={w} h={h} />
  </div>
);
const row: CSSProperties = { display: "flex", flexWrap: "wrap", gap: "var(--space-5)", marginBottom: "var(--space-5)" };

const parts: ChartDoc["series"] = [{ column: "Hardware" }, { column: "Service" }, { column: "Software" }];
/** one chart, for a specimen of something else that needs one */
export const sampleChart = () => face("Service and software grow faster than hardware", PLAN, spec({ type: "stacked", x: "Year", series: parts, rows: 4 }), 360, 280);

export function ChartDemo() {
  return (
    <div>
      <div style={row}>
        {face("Service and software grow faster than hardware", PLAN, spec({ type: "stacked", x: "Year", series: parts, rows: 4 }), 560, 360)}
        {face("Revenue reaches $162M in 2029", PLAN, spec({ x: "Year", series: [{ column: "Total", status: "projected" }], rows: 4 }), 360, 280)}
      </div>
      <div style={row}>
        {face("Storage takes the top off the evening peak", DAY, spec({ type: "line", x: "Hour", axis: "Demand", series: [{ column: "Load" }, { column: "With solar", status: "simulated" }, { column: "With storage", status: "simulated" }] }), 560, 340)}
        {face("Load peaks between six and seven", DAY, spec({ type: "area", x: "Hour", series: [{ column: "Load" }] }), 360, 260)}
      </div>
      <div style={row}>
        {face("Three of five sites report their yield", SITES, spec({ x: "Site", series: [{ column: "Yield" }] }), 560, 300)}
        {face("Each part of revenue, side by side", PLAN, spec({ x: "Year", series: [...parts, { column: "Total", status: "projected" }], rows: 4 }), 360, 300)}
      </div>
      <div style={row}>
        {face("Hardware leads, and the rest follow", PLAN, spec({ type: "line", x: "Year", series: parts.map((s) => ({ ...s, status: "projected" as const })), rows: 4 }), 560, 300)}
        {face("Hardware alone, and small", PLAN, spec({ x: "Year", series: [{ column: "Hardware" }], rows: 4 }), 240, 180)}
      </div>
      <div style={row}>
        {face("A chart whose column was renamed", PLAN, spec({ x: "Quarter", series: parts }), 360, 200)}
        {face("A chart whose table left", null, spec({ x: "Year", series: parts }), 260, 200)}
        {face("Revenue against yield", { ...PLAN, "4,2": "12%" }, spec({ x: "Year", series: [{ column: "Hardware" }, { column: "Total" }] }), 260, 200)}
      </div>
      {face("Storage takes the top off the evening peak", DAY, spec({ type: "line", x: "Hour", axis: "Demand", series: [{ column: "Load" }, { column: "With solar", status: "simulated" }, { column: "With storage", status: "simulated" }] }), 1200, 560)}
    </div>
  );
}

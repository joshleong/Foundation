/** #/design: every kind of chart, each on the question it answers best (docs/charts.md). Made-up numbers, through the same reading a card uses. */

import type { CSSProperties } from "react";
import { chartCard, chartData, CHART_KINDS, type ChartDoc } from "@foundation/protocol";
import { ChartFace } from "../panels/ChartView";

type Rows = (string | number)[][];
const cells = (rows: Rows) => Object.fromEntries(rows.flatMap((r, y) => r.map((v, x) => [`${x},${y}`, v] as const)));
const hours = Array.from({ length: 24 }, (_, h) => h);
const bell = (h: number, at: number, w: number) => Math.exp(-((h - at) ** 2) / w);
const load = (h: number) => Math.round(4200 + 2300 * bell(h, 18.5, 14) + 1100 * bell(h, 10, 20));
const sun = (h: number) => Math.round(Math.max(0, h > 6 && h < 19 ? 1900 * Math.sin(((h - 6) / 13) * Math.PI) : 0));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const PLAN: Rows = [["Year", "Hardware", "Service", "Software"], ["2026", "$8M", "$2M", "$1M"], ["2027", "$26M", "$6M", "$3M"], ["2028", "$61M", "$18M", "$11M"], ["2029", "$96M", "$38M", "$28M"], ["2030", "$128M", "$66M", "$59M"]];
const DAY: Rows = [["Hour", "Load", "With solar"], ...hours.map((h) => [`${h}:00`, `${load(h)} MW`, `${load(h) - sun(h)} MW`])];
const YEAR: Rows = [["Month", "Low", "Middle", "High"], ...MONTHS.map((m, i) => { const v = 40 + i * 9 + 14 * Math.sin(i / 1.7); return [m, Math.round(v - 6 - i * 2.4), Math.round(v), Math.round(v + 6 + i * 3.1)]; })];
const FAMILY: Rows = [["Hour", ...Array.from({ length: 28 }, (_, k) => `Day ${k + 1}`)], ...hours.map((h) => [`${h}:00`, ...Array.from({ length: 28 }, (_, k) => Math.round(120 + (300 + k * 32) * bell(h, 8.5 + Math.sin(k) * 1.2, 9) + (420 + k * 24) * bell(h, 18.5 + Math.cos(k * 1.3), 11)))])];
const RACE: Rows = [["Week", ...Array.from({ length: 12 }, (_, k) => `Line ${k + 1}`)], ...Array.from({ length: 14 }, (_, w) => [`W${w + 1}`, ...Array.from({ length: 12 }, (_, k) => Math.round(50 + 26 * Math.sin(w / 2.6 + k * 1.1) + k * 2 + (k === 7 ? w * 4 : 0)))])];
const RIDGE: Rows = [["Month", "Harbour", "Hill", "Valley", "Coast"], ...MONTHS.map((m, i) => [m, ...[0, 1, 2, 3].map((k) => Math.round(80 + 190 * bell(i, 3 + k * 1.6, 5 + k) + 120 * bell(i, 9 - k * 0.5, 3) + k * 12))])];
const SITES: Rows = [["Site", "Yield", "Goal", "Before"], ["Assembly hall", "96%", "95%", "71%"], ["Harbour line two", "88%", "95%", "64%"], ["Winding shop", "81%", "90%", "77%"], ["Test cell", "74%", "85%", "38%"], ["Pilot plant", "52%", "80%", "41%"]];
const COST: Rows = [["Part", "Cost"], ["Compressor", "$310"], ["Heat exchanger", "$265"], ["Inverter", "$190"], ["Cabinet", "$140"], ["Fan", "$85"], ["Wiring", "$45"], ["Assembly", "$120"], ["Total", "$1,155"]];
const PIPE: Rows = [["Step", "Homes"], ["Asked", 1240], ["Visited", 730], ["Quoted", 512], ["Signed", 208], ["Installed", 164]];
const FLOW: Rows = [["From", "To", "Units"], ["Steel mill", "Stamping", 420], ["Copper works", "Coils", 260], ["Chip supplier", "Boards", 180], ["Stamping", "Assembly", 400], ["Coils", "Assembly", 250], ["Boards", "Assembly", 175], ["Assembly", "Homes", 510], ["Assembly", "Offices", 215], ["Assembly", "Spares", 90]];
const WORK: Rows = [["Work", "Start", "End", "Kind"], ["Prototype", "2026-01", "2026-05", "Done"], ["Field test", "2026-04", "2026-11", "Done"], ["Safety listing", "2026-09", "2027-03", "Planned"], ["Pilot line", "2026-12", "2027-07", "Planned"], ["First hundred homes", "2027-04", "2027-12", "Planned"], ["Launch", "2027-10", "", "Planned"]];
const SHIFT: Rows = [["Person", "Start", "End", "Unit"], ...["Ada", "Bo", "Cy", "Di", "Eli"].flatMap((p, i) => Array.from({ length: 13 }, (_, k): (string | number)[] => { const s = 8 * i + k * 34 + ((k * i * 7) % 11); return [p, s, s + 18 + ((k * 5 + i * 3) % 14), `Unit ${1 + ((k + i * 2) % 7)}`]; }))];
const HOMES: Rows = [["Floor area", "Peak load", "People", "Kind"], ...Array.from({ length: 34 }, (_, i) => [`${60 + ((i * 47) % 190)} m²`, `${(1.6 + ((i * 47) % 190) / 42 + Math.sin(i * 2.1) * 0.9).toFixed(1)} kW`, 1 + ((i * 7) % 5), ["Flat", "House", "Shop"][i % 3]!])];
const WEEK: Rows = [["Hour", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], ...hours.map((h) => [`${h}:00`, ...[0, 1, 2, 3, 4, 5, 6].map((d) => Math.round(20 + (d > 4 ? 30 : 62) * bell(h, 8 + (d > 4 ? 3 : 0), 5) + 70 * bell(h, 18 + d * 0.2, 7)))])];
const SHARE: Rows = [["Where it goes", "Energy"], ["Heating", "46%"], ["Cooling", "21%"], ["Hot water", "16%"], ["Light", "9%"], ["Other", "8%"]];
const FLEET: Rows = [["State", "Units"], ["Running", 118], ["On a van", 26], ["In the shop", 9], ["Waiting for a part", 7]];
const CLASSES: Rows = [["Class", "Weight"], ["Frame", 412], ["Coil", 268], ["Compressor", 221], ["Cabinet", 180], ["Fan", 96], ["Boards", 64], ["Pipes", 58], ["Insulation", 41], ["Screws", 22], ["Labels", 6]];
const UNITS: Rows = [["Month", "Units"], ...MONTHS.map((m, i) => [m, Math.round(40 + i * 22 + 60 * bell(i, 7, 4))])];

const LINE: Rows = [["Step", "Minutes", "Asked for"], ["Cut", 3.1, 4], ["Bend", 3.4, 4], ["Weld", 5.2, 4], ["Paint", 3.8, 4], ["Fit", 4.4, 4], ["Test", 2.6, 4]];

type Ask = Omit<ChartDoc, "table" | "series"> & { series: string[]; status?: "projected" | "simulated" };
const ASKS: [title: string, rows: Rows, ask: Ask][] = [
  ["Hardware grows sixteenfold in four years", PLAN, { type: "area", x: "Year", series: ["Hardware"], headline: "last" }],
  ["The same plan, not yet booked", PLAN, { type: "area", x: "Year", series: ["Hardware"], status: "projected" }],
  ["Hardware passes $100M in 2030", PLAN, { type: "bar", x: "Year", series: ["Hardware"] }],
  ["Service and software catch up with hardware", PLAN, { type: "stacked", x: "Year", series: ["Hardware", "Service", "Software"], headline: "last", focus: "Software" }],
  ["August is the first month past 250", UNITS, { type: "dots", x: "Month", series: ["Units"], unit: "units", headline: "total", focus: "Aug" }],
  ["Spring starts slowly", UNITS, { type: "lollipop", x: "Month", series: ["Units"], unit: "units", focus: "Mar" }],
  ["Half the cost is the compressor and the exchanger", COST, { type: "waterfall", x: "Part", series: ["Cost"] }],
  ["Four of five sites are above seventy", SITES, { type: "meters", x: "Site", series: ["Yield"] }],
  ["Only the assembly hall is past its goal", SITES, { type: "bullet", x: "Site", series: ["Yield"], target: "Goal", focus: "Assembly hall" }],
  ["The test cell came the furthest", SITES, { type: "range", x: "Site", series: ["Before", "Yield"], focus: "Test cell" }],
  ["One in eight who ask ends up installed", PIPE, { type: "funnel", x: "Step", series: ["Homes"], unit: "homes" }],
  ["Solar empties the middle of the day", DAY, { type: "line", x: "Hour", series: ["Load", "With solar"], focus: "With solar", pins: [{ at: "13:00", text: "1.9 GW of sun at one o’clock", series: "With solar" }] }],
  ["Load peaks between six and seven", DAY, { type: "area", x: "Hour", series: ["Load"], headline: "peak" }],
  ["Three price steps in a day", [["Hour", "Price"], ...hours.map((h) => [`${h}:00`, h < 7 ? "$0.12" : h < 16 ? "$0.21" : h < 21 ? "$0.38" : "$0.16"] as [string, string])], { type: "step", x: "Hour", series: ["Price"] }],
  ["Six in the evening sets the bill", DAY, { type: "needles", x: "Hour", series: ["Load"], pins: [{ at: "18:00", text: "The peak the grid is built for" }] }],
  ["The evening is where the energy goes", DAY, { type: "field", x: "Hour", series: ["Load"], axis: "Demand" }],
  ["The range widens as the year goes on", YEAR, { type: "band", x: "Month", series: ["Low", "Middle", "High"], unit: "units" }],
  ["Every day has the same two hills", FAMILY, { type: "contours", x: "Hour", series: FAMILY[0]!.slice(1).map(String), unit: "MWh", headline: "peak", focus: "Day 28", pins: [{ at: "9:00", text: "Morning" }, { at: "18:00", text: "Evening, and higher" }] }],
  ["Line 8 climbs past the rest", RACE, { type: "streams", x: "Week", series: RACE[0]!.slice(1).map(String), focus: "Line 8" }],
  ["Each district peaks later than the last", RIDGE, { type: "surface", x: "Month", series: ["Harbour", "Hill", "Valley", "Coast"], unit: "kW" }],
  ["Listing and the pilot line overlap by three months", WORK, { type: "timeline", x: "Work", series: ["Start", "End"], group: "Kind", focus: "Launch" }],
  ["Unit 4 waits for the pump twice", SHIFT, { type: "timeline", x: "Person", series: ["Start", "End"], group: "Unit", unit: "min", focus: "Unit 4" }],
  ["Larger homes draw more, but not evenly", HOMES, { type: "scatter", x: "Floor area", series: ["Peak load"], size: "People", group: "Kind" }],
  ["Every site improved, one by twice as much", SITES, { type: "slope", x: "Site", series: ["Before", "Yield"] }],
  ["Weekends start later", WEEK, { type: "heat", x: "Hour", series: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], unit: "kW" }],
  ["The day on a clock", DAY, { type: "radial", x: "Hour", series: ["Load", "With solar"] }],
  ["Two thirds of what is built goes to homes", FLOW, { type: "sankey", x: "From", to: "To", series: ["Units"], unit: "units", focus: "Homes" }],
  ["Welding holds the whole line up", LINE, { type: "process", x: "Step", series: ["Minutes"], target: "Asked for", unit: "min" }],
  ["Nearly half the energy is heat", SHARE, { type: "ring", x: "Where it goes", series: ["Energy"] }],
  ["Three quarters of the fleet is running", FLEET, { type: "waffle", x: "State", series: ["Units"], unit: "units" }],
  ["Frame and coil are half the weight", CLASSES, { type: "treemap", x: "Class", series: ["Weight"], unit: "kg" }],
  ["Units a month", UNITS, { type: "figure", x: "Month", series: ["Units"], unit: "units" }],
  ["Planned revenue, drawn as a plan", PLAN, { type: "stacked", x: "Year", series: ["Hardware", "Service", "Software"], status: "projected" }],
  ["A simulated day, drawn as one", DAY, { type: "area", x: "Hour", series: ["With solar"], status: "simulated" }],
];

export function ChartKindsDemo() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: "var(--space-6)" }}>
      {ASKS.map(([title, rows, { status, series, ...ask }]) => {
        const data = chartData({ ...ask, table: "sample", series: series.map((column) => ({ column, ...(status ? { status } : {}) })) }, { name: "Sample", cells: cells(rows) });
        // the size its numbers deserve, as a card gets when nobody says one
        const { w, h } = data.ok ? chartCard(data) : { w: 300, h: 200 };
        return (
          <div key={title} data-chart-kind={ask.type} title={CHART_KINDS[ask.type].words} style={{ width: w, height: h, borderRadius: "var(--radius-card)", boxShadow: "0 0 0 1px var(--color-line)", overflow: "hidden", flex: "none" } as CSSProperties}>
            <ChartFace title={title} data={data} w={w} h={h} />
          </div>
        );
      })}
    </div>
  );
}

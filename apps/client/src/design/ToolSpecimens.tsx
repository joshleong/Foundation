/**
 * The design page's Vision tools (2026-12-05): the tool card (panels/ToolView.tsx) in its four states, with the
 * catalogue entries and results Vision's runner gives (its words and figures, from a real run of each tool): WoodForm
 * idle, ShapeForm ok with its files, the PEO stage failed on a check, SystemForm stale with a field from the wire, and
 * one an agent set up. At 260, 360 and 560 px.
 */

import { toolParamsHash, type ToolRunState, type ToolSpec } from "@foundation/protocol";
import { ToolFace } from "../panels/ToolView";

const NOW = Date.parse("2026-12-05T14:30:00");

const WOOD: ToolSpec = {
  id: "woodform.organiser",
  name: "WoodForm organiser",
  about: "An organiser for a drawer or a cabinet, from one of WoodForm's designs fitted to your space, with its sheets as DXF and SVG, a draft G-code a cutter a sheet for a 3-axis router, and its cut list.",
  params: [
    { name: "preset", label: "Design to start from", kind: "choice", default: "dresser", choices: [{ value: "dresser", label: "Dresser top" }, { value: "pantry", label: "Pantry drawer" }, { value: "workshop", label: "Workshop drawer" }, { value: "blank", label: "Empty drawer" }] },
    { name: "name", label: "Name", kind: "text", default: "Dresser top" },
    { name: "width", label: "Space width", kind: "number", unit: "mm", default: 900 },
    { name: "depth", label: "Space depth", kind: "number", unit: "mm", default: 420 },
    { name: "height", label: "Space height", kind: "number", unit: "mm", default: 150 },
    { name: "cutter", label: "End mill diameter", kind: "number", unit: "mm", default: 6.35 },
  ],
  outputs: [
    { port: "cutList", label: "Cut list", type: "table" },
    { port: "sheets", label: "Sheets to cut (DXF, SVG)", type: "files" },
    { port: "gcode", label: "Draft G-code, a cutter a sheet", type: "files" },
  ],
  open: "http://localhost:1420/?view=model",
};

const SHAPE: ToolSpec = {
  id: "shapeform.board",
  name: "ShapeForm surfboard",
  about: "A surfboard grown from one of ShapeForm's starting boards at your length, width and thickness, built by its engine into a closed mesh with its volume and areas, with the board as an STL, its frame's cut sheets as DXF, and the shaping machine's deck and bottom G-code.",
  params: [
    { name: "family", label: "Board", kind: "choice", default: "shortboard", choices: [{ value: "shortboard", label: "Shortboard" }, { value: "fish", label: "Fish" }, { value: "longboard", label: "Longboard" }] },
    { name: "length", label: "Length", kind: "number", unit: "mm", default: 1778 },
    { name: "width", label: "Width", kind: "number", unit: "mm", default: 476 },
    { name: "thickness", label: "Thickness", kind: "number", unit: "mm", default: 59 },
  ],
  outputs: [
    { port: "board", label: "The board (STL)", type: "model" },
    { port: "facts", label: "The board's facts", type: "table" },
    { port: "gcode", label: "Shaping G-code, deck and bottom", type: "files" },
  ],
  open: "http://localhost:1420/?view=model",
};

const PEO: ToolSpec = {
  id: "power.peo",
  name: "PEO power stage",
  about: "The pulsed power stage for plasma electrolytic oxidation of aluminium, designed from its electrical spec: its losses and checks, its bill of materials, every wire, and the commissioning steps in order.",
  params: [
    { name: "vDc", label: "Bus voltage at the operating point", kind: "number", unit: "V", default: 600, min: 30, max: 1000 },
    { name: "iAvg", label: "Average current", kind: "number", unit: "A", default: 6.5, min: 0.1, max: 40 },
    { name: "duty", label: "Duty (share of each period on)", kind: "number", default: 0.3, min: 0.05, max: 0.9 },
    { name: "device", label: "Switch", kind: "choice", default: "sic1200", choices: [{ value: "sic1200", label: "1200 V · 40 mΩ SiC" }, { value: "gan650", label: "650 V · 50 mΩ GaN" }] },
  ],
  outputs: [
    { port: "bom", label: "Bill of materials", type: "table" },
    { port: "checks", label: "Checks and losses", type: "table" },
  ],
  open: "http://localhost:1420/?view=circuits",
};

const DAY: ToolSpec = {
  id: "system.day",
  name: "SystemForm day",
  about: "A whole thermal-electric system (heat pumps, rooms, tanks, solar, batteries, the panel) run through a day minute by minute: where the power came from and went, the rooms' temperatures, and what it cost beside the ordinary way.",
  params: [
    { name: "sample", label: "System", kind: "choice", default: "home", choices: [{ value: "home", label: "A home" }, { value: "node", label: "A home node" }, { value: "commercial", label: "A commercial floor" }] },
    { name: "scenario", label: "Climate and day", kind: "choice", default: "honolulu-summer", choices: [{ value: "honolulu-summer", label: "Honolulu, summer" }, { value: "phoenix-heat", label: "Phoenix, a heat wave" }] },
  ],
  outputs: [{ port: "day", label: "The day, every 15 minutes", type: "table" }],
  open: "http://localhost:1420/?view=systems",
};

const f = (port: string, name: string, kind: string, bytes: number) => ({ port, name, fileId: `f_${name}`, kind, bytes });

const SHAPE_OK: ToolRunState = {
  status: "ok",
  summary: "A shortboard 1778 × 476 × 59.2 mm of 26.6 L and 0.646 m² of plan, as an STL of 70196 triangles, a frame of 21 parts on 1 sheet and 172 shaping passes taking about 101 minutes with a 12 mm ball.",
  metrics: [
    { label: "Volume", value: 26.563, unit: "L" },
    { label: "Plan area", value: 0.646, unit: "m²" },
    { label: "Thickness", value: 59.2, unit: "mm" },
    { label: "Frame parts", value: 21 },
    { label: "Shaping passes", value: 172 },
    { label: "Shaping time", value: 101, unit: "min" },
  ],
  ranAt: NOW - 3 * 60_000,
  ranBy: "Josh Leong",
  ms: 1755,
  paramsHash: toolParamsHash({}),
  files: [f("board", "shortboard.stl", "stl", 3509884), f("frame", "frame/shortboard-sheet-1.dxf", "dxf", 807272), f("frame", "frame/shortboard-sheet-1.svg", "svg", 238141), f("gcode", "cam/shortboard-deck.nc", "nc", 572263), f("gcode", "cam/shortboard-bottom.nc", "nc", 589431)],
};

const PEO_ERR: ToolRunState = {
  status: "error",
  error: "PEO power stage failed: the 650 V GaN switch is below the 1000 V bus at this operating point; choose a 1200 V part or lower the bus.",
  ranAt: NOW - 40_000,
  ranBy: "Josh Leong",
  ms: 2140,
  files: [],
};

const DAY_STALE: ToolRunState = {
  status: "ok",
  summary: "A home on Honolulu, summer: 39.3 kWh used, 33.3 kWh of sun, 8.2 kWh from the grid at a peak of 2.1 kW, heat pumps at a COP of 4.37, 79 % self-supplied; net cost 3.38 USD, 15.73 USD less than resistance heat.",
  metrics: [
    { label: "Load", value: 39.314, unit: "kWh" },
    { label: "Solar", value: 33.285, unit: "kWh" },
    { label: "Self-supplied", value: 79.217, unit: "%" },
  ],
  ranAt: NOW - 25 * 60_000,
  ranBy: "Kai",
  ms: 959,
  // the hash of other values than it asks now: stale
  paramsHash: "0:old",
  wired: { scenario: "phoenix-heat" },
  files: [f("day", "day.csv", "csv", 17199), f("document", "system.json", "json", 7488)],
};

function Card({ width, children }: { width: number; children: React.ReactNode }) {
  return <div style={{ width, height: 420, background: "var(--color-raise)", borderRadius: "var(--radius-card)", boxShadow: "var(--shadow-sheet)", overflow: "hidden" }}>{children}</div>;
}

function Row({ width }: { width: number }) {
  return (
    <div data-design-tools-row={width} style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-4)", alignItems: "flex-start" }}>
      <Card width={width}>
        <ToolFace name="WoodForm organiser" spec={WOOD} tool={{ id: WOOD.id, params: { width: 760 } }} state={undefined} onTool={() => {}} onRun={() => {}} now={NOW} />
      </Card>
      <Card width={width}>
        <ToolFace name="ShapeForm surfboard" spec={SHAPE} tool={{ id: SHAPE.id, params: {} }} state={SHAPE_OK} onTool={() => {}} onRun={() => {}} onShowModel={() => {}} now={NOW} />
      </Card>
      <Card width={width}>
        <ToolFace name="PEO power stage" spec={PEO} tool={{ id: PEO.id, params: { device: "gan650", vDc: 1000 } }} state={PEO_ERR} onTool={() => {}} onRun={() => {}} now={NOW} />
      </Card>
      <Card width={width}>
        <ToolFace name="SystemForm day" spec={DAY} tool={{ id: DAY.id, params: { sample: "home" }, setUpBy: "Wren" }} state={DAY_STALE} onTool={() => {}} onRun={() => {}} now={NOW} />
      </Card>
    </div>
  );
}

/** a tool card that can't run here: Vision isn't on the server's computer, and a viewer's */
function Missing() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-4)" }}>
      <Card width={360}>
        <ToolFace name="ComputeForm node" spec={undefined} missing="Vision isn't on this server's computer: there is no tools/foundation-tool.ts beside Foundation. Check Vision out beside it, and its tools appear here." tool={{ id: "compute.node", params: {} }} state={undefined} runBlock="Vision isn't on this server's computer." now={NOW} />
      </Card>
      <Card width={360}>
        <ToolFace name="WoodForm organiser" spec={WOOD} tool={{ id: WOOD.id, params: {} }} state={undefined} readOnly runBlock="View only: someone who can edit this grid runs it." now={NOW} />
      </Card>
    </div>
  );
}

export function ToolSpecimens() {
  return (
    <div data-design-tools style={{ display: "grid", gap: "var(--space-6)" }}>
      <Row width={360} />
      <Row width={260} />
      <Row width={560} />
      <Missing />
    </div>
  );
}

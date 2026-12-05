/**
 * A stand-in for Vision's runner (C:\Dev\Vision\tools\foundation-tool.ts), speaking the same contract, so the tests
 * never depend on Vision being checked out: `--list` prints a catalogue; `<id> --params <file> --out <dir>` writes
 * result.json and the files it names. The `mode` param of standin.box picks a way to go wrong: badsha (a file isn't
 * what it says), escape (a file outside its folder), junction (a file reached through a folder that is a link out of
 * its folder: a junction on Windows, a symlink elsewhere), bigtable (600 rows), hang (never ends), exit2 (a bad
 * param), fail (exit 1). Every run also lists the names in its environment on the `env` port, so a test sees what it
 * got. A copy of it with a `launches.log` beside it writes a line there each time it is started.
 */
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const launches = join(dirname(fileURLToPath(import.meta.url)), "launches.log");
if (existsSync(launches)) appendFileSync(launches, `${process.argv.slice(2).join(" ")}\n`);

const OPEN = "http://localhost:1420/?view=model";
const tools = [
  {
    id: "standin.box",
    name: "Stand-in box",
    about: "A box of the width you give, with its cut list, a G-code file, a model and its design.",
    params: [
      { name: "width", label: "Width", kind: "number", unit: "mm", default: 400, min: 1, max: 1000 },
      { name: "mode", label: "Mode", kind: "choice", default: "ok", choices: ["ok", "badsha", "escape", "junction", "bigtable", "hang", "exit2", "fail"].map((v) => ({ value: v, label: v })) },
      { name: "name", label: "Name", kind: "text", default: "Box" },
    ],
    outputs: [
      { port: "cutList", label: "Cut list", type: "table" },
      { port: "gcode", label: "G-code", type: "files" },
      { port: "board", label: "The model (STL)", type: "model" },
      { port: "design", label: "The design", type: "json" },
      { port: "env", label: "Its environment's names", type: "table" },
    ],
    open: OPEN,
  },
  {
    id: "woodform.organiser",
    name: "WoodForm organiser",
    about: "A stand-in organiser.",
    params: [{ name: "width", label: "Space width", kind: "number", unit: "mm", default: 900 }],
    outputs: [
      { port: "cutList", label: "Cut list", type: "table" },
      { port: "gcode", label: "Draft G-code", type: "files" },
    ],
    open: OPEN,
  },
  {
    id: "shapeform.board",
    name: "ShapeForm surfboard",
    about: "A stand-in board.",
    params: [{ name: "length", label: "Length", kind: "number", unit: "mm", default: 1778 }],
    outputs: [
      { port: "board", label: "The board (STL)", type: "model" },
      { port: "facts", label: "The board's facts", type: "table" },
    ],
    open: OPEN,
  },
  {
    id: "system.day",
    name: "SystemForm day",
    about: "A stand-in day.",
    params: [{ name: "sample", label: "System", kind: "choice", default: "home", choices: [{ value: "home", label: "A home" }] }],
    outputs: [{ port: "day", label: "The day, every 15 minutes", type: "table" }],
    open: "http://localhost:1420/?view=systems",
  },
];

const say = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const args = process.argv.slice(2);
const flag = (n) => (args.indexOf(n) >= 0 ? args[args.indexOf(n) + 1] : undefined);

if (args[0] === "--list") {
  process.stdout.write(`${JSON.stringify({ format: "vision.foundation-tools/1", tools }, null, 2)}\n`);
} else {
  const tool = tools.find((t) => t.id === args[0]);
  const out = flag("--out");
  const asked = JSON.parse(readFileSync(flag("--params"), "utf8"));
  const p = { width: 400, mode: "ok", name: "Box", length: 1778, sample: "home", ...asked };
  if (!tool || !out) {
    say({ error: "Name a tool." });
    process.exitCode = 2;
  } else if (p.mode === "exit2") {
    say({ error: "Width must be at least 1 mm." });
    process.exitCode = 2;
  } else if (p.mode === "fail") {
    say({ error: "the engine fell over" });
    process.exitCode = 1;
  } else if (p.mode === "hang") {
    setInterval(() => {}, 1000);
  } else {
    const files = [];
    const put = (port, path, text) => {
      const abs = join(out, path);
      mkdirSync(dirname(abs), { recursive: true });
      const body = Buffer.from(text);
      writeFileSync(abs, body);
      files.push({ port, path, kind: path.split(".").pop(), sha256: createHash("sha256").update(body).digest("hex"), bytes: body.length });
    };
    mkdirSync(out, { recursive: true });
    const w = Number(p.width);
    const tables = [];
    const ports = new Set(tool.outputs.map((o) => o.port));
    if (ports.has("cutList")) tables.push({ port: "cutList", name: "Cut list", rows: [["No.", "Part", "Long (mm)", "Wide (mm)"], [1, "Base", w, 300], [2, "Side", w, 80], [3, "Divider", 280, 80]] });
    if (ports.has("facts")) tables.push({ port: "facts", name: "The board's facts", rows: [["What", "Value", "Unit"], ["Length", Number(p.length), "mm"], ["Volume", 26.6, "L"]] });
    if (ports.has("day")) tables.push({ port: "day", name: "The day", rows: [["Hour", "Solar (kW)", "Load (kW)", "Battery charge (%)"], ["00:00", 0, 1.2, 80], ["12:00", 4.1, 1.6, 95], ["12:15", 4.3, 1.5, 96], ["18:00", 0.2, 2.4, 70]] });
    if (ports.has("env")) tables.push({ port: "env", name: "Environment", rows: [["Name"], ...Object.keys(process.env).sort().map((k) => [k])] });
    if (p.mode === "bigtable") tables.push({ port: "cutList", name: "Too long", rows: [["n"], ...Array.from({ length: 600 }, (_, i) => [i])] });
    if (ports.has("gcode")) put("gcode", "gcode/box-sheet1.nc", `(box ${w} mm)\nG21\nG0 X0 Y0\nG1 X${w} Y0 F1200\nG1 X${w} Y300\nM30\n`);
    if (ports.has("board")) put("board", "box.stl", `solid box\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex ${w || Number(p.length)} 0 0\nvertex 0 300 0\nendloop\nendfacet\nendsolid box\n`);
    if (ports.has("design")) put("design", "design.json", JSON.stringify({ format: "standin/1", width: w, name: p.name }));
    if (p.mode === "badsha") files[0].sha256 = "0".repeat(64);
    if (p.mode === "escape") {
      writeFileSync(join(out, "..", "escape.txt"), "outside");
      files.push({ port: tool.outputs[1]?.port ?? "gcode", path: "../escape.txt", kind: "txt", sha256: createHash("sha256").update("outside").digest("hex"), bytes: 7 });
    }
    if (p.mode === "junction") {
      const elsewhere = join(out, "..", "elsewhere");
      mkdirSync(elsewhere, { recursive: true });
      writeFileSync(join(elsewhere, "secret.txt"), "outside");
      symlinkSync(elsewhere, join(out, "linked"), process.platform === "win32" ? "junction" : "dir");
      files.push({ port: "gcode", path: "linked/secret.txt", kind: "txt", sha256: createHash("sha256").update("outside").digest("hex"), bytes: 7 });
    }
    const result = {
      format: "vision.foundation-tool-result/1",
      tool: tool.id,
      params: p,
      summary: `${p.name}: ${w} mm wide, 3 parts, 1 program.`,
      metrics: [
        { label: "Parts", value: 3 },
        { label: "Width", value: w, unit: "mm" },
      ],
      tables,
      files,
      open: tool.open,
      generatedAt: new Date().toISOString(),
    };
    writeFileSync(join(out, "result.json"), `${JSON.stringify(result)}\n`);
    say(result);
  }
}

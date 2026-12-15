#!/usr/bin/env node
/**
 * A small swarm on a stage (scripts/swarm-stage.mjs), with no model: the stage's agents, each on its own token and
 * going by its own name, build a grid at once through the HTTP tools. It is what docs/evidence/2026-12-09_kept-grids
 * was filmed from, and a pattern for a real swarm: one bearer and one `?as=` name per agent, a request_id on every
 * write, and a pause between steps so a film can follow.
 *
 *   node scripts/swarm-example.mjs <name> [--pace ms]
 *
 * Ada writes the brief and the list of parts; Babbage makes the parts table and a split node the list feeds; Curie
 * counts the table into a totals note. Three sections, notes, a table, two nodes and three wires.
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const win = process.platform === "win32";
const name = process.argv[2];
if (!name || name.startsWith("--")) {
  console.error("usage: node scripts/swarm-example.mjs <name> [--pace ms]");
  process.exit(2);
}
const paceAt = process.argv.indexOf("--pace");
const pace = paceAt >= 0 ? Number(process.argv[paceAt + 1]) || 0 : 1200;
const data = join(resolve(process.env.FOUNDATION_SWARM_DATA || (win ? "C:\\Dev\\foundation-swarm-data" : join(homedir(), "foundation-swarm-data"))), name);
const file = join(data, "stage.json");
if (!existsSync(file)) {
  console.error(`No stage ${name}: start it first (node scripts/swarm-stage.mjs ${name})`);
  process.exit(2);
}
const stage = JSON.parse(readFileSync(file, "utf8"));
if (stage.agents.length < 3) throw new Error("this example needs a stage with 3 agents (--agents 3)");
const [ada, babbage, curie] = stage.agents;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** one agent's tool call, on its own token and under its own name */
function agent(a) {
  let n = 0;
  return async (tool, input = {}) => {
    const write = !["read_board", "read_card", "keep_grid"].includes(tool);
    const url = `${stage.server}/api/boards/${encodeURIComponent(stage.board)}/tools/${tool}?as=${encodeURIComponent(a.name)}`;
    const res = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${a.token}`, "content-type": "application/json" }, body: JSON.stringify(write && tool !== "connect" ? { ...input, request_id: `${name}-${a.name}-${++n}` } : input) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${a.name} ${tool}: ${res.status} ${body.error ?? ""}`);
    console.log(`${a.name.padEnd(8)} ${tool}${input.title || input.name ? ` “${input.title ?? input.name}”` : ""}`);
    await wait(pace);
    return body.result;
  };
}
const A = agent(ada);
const B = agent(babbage);
const C = agent(curie);

// the stage's grid starts with one empty section: Ada makes it the brief, while the others make theirs
const sections = await Promise.all([
  A("read_board").then(() => A("rename_section", { section: "Section 1", name: "Brief" }).catch(() => A("add_section", { name: "Brief" }))),
  B("add_section", { name: "Parts" }),
  C("add_section", { name: "Totals" }),
]);
void sections;

const [made, table] = await Promise.all([
  (async () => {
    await A("add_note", { section: "Brief", title: "Brief", markdown: "# A small motor\n\nThree parts, listed here, put in a table and counted. Built by three agents at once.", text_size: "l" });
    const list = await A("add_note", { section: "Brief", title: "Parts list", markdown: "rotor\nstator\nshaft" });
    await A("add_note", { section: "Brief", title: "Rule", markdown: "- one card per idea\n- wires show where words go" });
    return list;
  })(),
  (async () => {
    const t = await B("add_table", { section: "Parts", name: "Parts", columns: ["Part", "Qty", "Material"], rows: [["Rotor", 1, "Steel"], ["Stator", 1, "Copper"], ["Shaft", 2, "Steel"]] });
    await B("add_note", { section: "Parts", title: "Parts note", markdown: "Quantities from the brief; materials are a first guess." });
    return t;
  })(),
  (async () => {
    await C("add_note", { section: "Totals", title: "How it's counted", markdown: "The table's rows go into a count node, and its answer into the note below." });
  })(),
]);

const [split, count] = await Promise.all([B("add_node", { section: "Parts", op: "split", name: "Split the list" }), C("add_node", { section: "Totals", op: "count", name: "Count parts" })]);
const total = await C("add_note", { section: "Totals", title: "Total", markdown: "(the count arrives here)" });

await Promise.all([
  B("connect", { from_panel: made.id, from_port: "text", to_panel: split.id, to_port: "in", label: "lines" }),
  C("connect", { from_panel: table.id, from_port: "rows", to_panel: count.id, to_port: "in", label: "rows" }),
]);
await C("connect", { from_panel: count.id, from_port: "out", to_panel: total.id, to_port: "text", label: "count" });

const board = await A("read_board");
console.log(`\nDone. ${typeof board === "string" ? board.split("\n").length : "?"} lines on the board.`);

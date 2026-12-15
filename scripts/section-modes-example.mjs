#!/usr/bin/env node
/**
 * Three sections that show a section's three modes, built on a stage (scripts/swarm-stage.mjs) through the HTTP tools
 * (2026-12-14, Josh: "build a few boards … to exemplify, I could imagine flow mode pins the chatform window to the
 * right, while you are able to scroll through things in the flow mode panel"). No model: the stage's first agent, on
 * its own token and under its own name, with a request_id on every write.
 *
 *   node scripts/swarm-stage.mjs <name> --agents 1 --server-port 15633 --client-port 15653    # leave it running
 *   node scripts/section-modes-example.mjs <name>
 *
 * - **Reading room** (Flow): a brief and a run of notes that wrap like a page and scroll, a reference pinned to the
 *   left, and, where the server has an open ChatForm channel the agent's person can see, that conversation pinned
 *   to the right.
 * - **Parts wall** (Grid): a table and notes standing in cells.
 * - **Pin board** (Free): notes that stand where a person puts them (new ones take an open place).
 *
 * The grid can then be kept (`npm run grid:keep`, docs/grids/README.md): a kept grid holds the notes, the table, each
 * section's mode and each pin, and never a conversation, so the chat card is left out of the file and comes with a run
 * of this script instead.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const win = process.platform === "win32";
const name = process.argv[2];
if (!name || name.startsWith("--")) {
  console.error("usage: node scripts/section-modes-example.mjs <stage name>");
  process.exit(2);
}
const data = join(resolve(process.env.FOUNDATION_SWARM_DATA || (win ? "C:\\Dev\\foundation-swarm-data" : join(homedir(), "foundation-swarm-data"))), name);
const file = join(data, "stage.json");
if (!existsSync(file)) {
  console.error(`No stage ${name}: start it first (node scripts/swarm-stage.mjs ${name})`);
  process.exit(2);
}
const stage = JSON.parse(readFileSync(file, "utf8"));
const who = stage.agents[0];
const READS = ["read_board", "read_card", "keep_grid", "chat_channels"];
/** a write is named by what it asks for: running the script again repeats nothing, and a changed step is a new one */
const named = (t, input) => `modes-${t}-${createHash("sha256").update(JSON.stringify(input)).digest("hex").slice(0, 16)}`;
async function tool(t, input = {}) {
  const url = `${stage.server}/api/boards/${encodeURIComponent(stage.board)}/tools/${t}?as=${encodeURIComponent(who.name)}`;
  const body = READS.includes(t) ? input : { ...input, request_id: named(t, input) };
  const res = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${who.token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${t}: ${res.status} ${out.error ?? ""}`);
  console.log(`${t}${input.title || input.name || input.section ? ` “${input.title ?? input.name ?? input.section}”` : ""}`);
  return out.result;
}

// ---------- Reading room: Flow ----------
await tool("rename_section", { section: "Section 1", name: "Reading room" }).catch(() => tool("add_section", { name: "Reading room" }));
const contents = await tool("add_note", {
  section: "Reading room",
  title: "On this page",
  markdown: "## On this page\n\n1. Why a section has modes\n2. Grid\n3. Flow\n4. Free\n5. Carrying between them\n6. What is drawn before you let go\n\nPinned to the left: it stays while the page scrolls.",
});
const pages = [
  ["Why a section has modes", "# Three ways to hold the same cards\n\nA section answers one question when you put a card in it: **what happens to the others?** Grid moves them out of the way. Flow wraps them around it. Free leaves them alone.", "l"],
  ["Grid", "## Grid\n\nThe room is cut into cells. A card covers whole cells and is drawn their size. Carried, it lands on the cells under it, and a card no bigger than it steps down out of the way.\n\nUse it for a wall of parts, a dashboard, a set of tables."],
  ["Flow", "## Flow\n\nCards keep their own size and run one after another, left to right, then onto the next row, like the words of a page. The section draws at full size and **scrolls**.\n\nUse it for a long read, a feed, a run of pictures with notes."],
  ["Pinning", "## Pinning is Flow's\n\nA card pinned left or right stands at that edge, the section's height, and stays while the rest scrolls: a conversation beside what it is about, a table of contents beside the page."],
  ["Scrolling", "## Moving through it\n\n- **Ctrl + scroll** over the section\n- the section's own scroll bar, at the flow's right edge\n- the pill at the foot, which says how many cards are below and goes down a page"],
  ["Free", "## Free\n\nEvery card stands where you put it, and they may overlap. The one you pick up comes to the front. Nothing is pinned and nothing moves for anything else.\n\nUse it for a mood board, a sketch, a pile you are still sorting."],
  ["Carrying between them", "## From one to another\n\nCarry a card out of its section and over another: the section it is over draws where it will land, **at the size it will have there**. A Grid shows its cells, a Flow its slot with the others already wrapped around it, a Free section the spot."],
  ["What is drawn", "## Before you let go\n\n*Lands here* is a dashed outline in the select colour. It is the section's own answer: letting go does exactly that, never something worked out again."],
  ["Switching", "## Switching keeps what it can\n\nInto Flow, the cards wrap in the order they read now. Into Free, each stands where it stood. Into Grid, each takes the cells under it."],
  ["Try it", "## Try it\n\n1. Scroll this section with Ctrl + scroll.\n2. Carry this note up the page: watch the others wrap.\n3. Carry it into *Parts wall*: its cells show.\n4. Carry it into *Pin board*: its spot shows."],
  ["Older grids", "## Grids from before\n\nA section an older build made Free still opens Free. One it knew nothing about, a Flow section, opens there as its grid: nothing is lost either way."],
  ["The end", "## The foot of the page\n\nThe pill is gone: nothing is below. The scroll bar's thumb is at the foot of its run."],
];
for (const [title, markdown, text_size] of pages) await tool("add_note", { section: "Reading room", title, markdown, ...(text_size ? { text_size } : {}) });
const pins = { section: "Reading room", mode: "flow", pin_left: [contents.id] };
// the conversation beside the page: an open channel this server already has (none: the page stands without it)
try {
  // the tool answers in lines: "<id> · #name (open) …"
  const lines = String(await tool("chat_channels", { limit: 20 })).split("\n");
  const open = { id: (lines.find((l) => l.includes("(open")) ?? "").split(" ")[0] };
  if (open.id.startsWith("ch_")) {
    const chat = await tool("add_chat_card", { channel: open.id, section: "Reading room" });
    if (chat?.id) pins.pin_right = [chat.id];
  } else console.log("(no ChatForm channel on this server: the page stands without a conversation)");
} catch (e) {
  console.log(`(no conversation pinned: ${e.message})`);
}
await tool("arrange_section", pins);

// ---------- Parts wall: Grid ----------
await tool("add_section", { name: "Parts wall", beside: "Reading room", side: "right" });
await tool("add_table", { section: "Parts wall", name: "Parts", columns: ["Part", "Qty", "Material", "State"], rows: [["Rotor", 1, "Steel", "In hand"], ["Stator", 1, "Copper", "Ordered"], ["Shaft", 2, "Steel", "In hand"], ["Bearing", 4, "Chrome steel", "Ordered"], ["Housing", 1, "Aluminium", "Drawn"]] });
for (const [title, markdown] of [
  ["Rotor", "### Rotor\n\nBalanced to G2.5. One in hand."],
  ["Stator", "### Stator\n\n12 slots, copper. On order, two weeks."],
  ["Shaft", "### Shaft\n\n8 mm, ground. Two in hand."],
  ["Bearing", "### Bearing\n\n608, sealed. Four on order."],
  ["Housing", "### Housing\n\nDrawn, not cut. Aluminium."],
  ["Next", "### Next\n\nCut the housing; fit the bearings when they arrive."],
])
  await tool("add_note", { section: "Parts wall", title, markdown });
await tool("arrange_section", { section: "Parts wall", mode: "grid" });

// ---------- Pin board: Free ----------
await tool("add_section", { name: "Pin board", beside: "Parts wall", side: "right" });
for (const [title, markdown, text_size] of [
  ["Pin board", "# Pin board\n\nPut anything anywhere.", "l"],
  ["Idea", "**What if** the housing were printed first, to check the fit?"],
  ["Question", "Does the shaft need a keyway, or is a flat enough?"],
  ["Seen", "The old motor ran hot at the rear bearing."],
  ["Later", "A cover for the terminals."],
])
  await tool("add_note", { section: "Pin board", title, markdown, ...(text_size ? { text_size } : {}) });
await tool("arrange_section", { section: "Pin board", mode: "free" });

console.log(`\nDone: ${stage.grid}`);

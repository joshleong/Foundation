/**
 * The conversation with an agent (characters/turnModel.ts, agentText.ts): a run's events become whole steps, a tool
 * step says whether it read or changed the grid and names what it was about, and formulas are set as formulas while
 * prices and code are left alone.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentEvent } from "@foundation/protocol";
import { actOf, answerOf, askText, assetsIn, turnSteps, turnTally } from "../src/characters/turnModel";
import { agentHtml, mathHtml } from "../src/characters/agentText";

const RUN: AgentEvent[] = [
  { type: "thinking", text: "The ask is a table. " },
  { type: "thinking", text: "I'll read the board first." },
  { type: "tool", name: "set_plan", input: { goal: "Parts", steps: [{ text: "Read the board", status: "active" }, { text: "Make the table", status: "pending" }] } },
  { type: "tool_result", name: "set_plan", ok: true, summary: "plan set" },
  { type: "tool", name: "mcp__foundation__read_board", input: {} },
  { type: "tool_result", name: "read_board", ok: true, summary: "## Section Creation" },
  { type: "tool", name: "add_table", input: { section: "Foundation", name: "Parts", rows: [["Vane", 4]], request_id: "r1", confirm: true } },
  { type: "tool_result", name: "add_table", ok: false, summary: "No such section; see /files/f_0123456789abcdef" },
  { type: "text", text: "I couldn't " },
  { type: "text", text: "make it." },
];

test("a run reads as steps: thinking whole, each call with what it was given and what came back", () => {
  const steps = turnSteps(RUN);
  assert.deepEqual(steps.map((s) => s.kind), ["thought", "tool", "tool", "tool", "said"]);
  assert.equal(steps[0].kind === "thought" && steps[0].text, "The ask is a table. I'll read the board first.");
  const [plan, read, add] = steps.slice(1, 4) as Array<Extract<ReturnType<typeof turnSteps>[number], { kind: "tool" }>>;
  assert.equal(plan.act, "plan");
  assert.deepEqual(plan.plan?.steps.map((s) => s.status), ["active", "pending"]);
  assert.equal(read.act, "read");
  assert.equal(read.label, "Read the board");
  assert.equal(read.result?.summary, "## Section Creation");
  assert.equal(add.act, "write");
  assert.equal(add.target, "Parts");
  assert.deepEqual(add.args.map((a) => a.key), ["section", "name", "rows"], "never request_id or confirm");
  assert.equal(add.result?.ok, false);
  assert.deepEqual(add.assets, ["/files/f_0123456789abcdef"], "a file its answer named");
  assert.equal(answerOf(steps), "I couldn't make it.");
  assert.deepEqual(turnTally(steps), { thoughts: 1, reads: 1, writes: 1, failed: 1 });
});

test("what a tool does to the grid, and an ask without the council's prefix", () => {
  assert.equal(actOf("search"), "read");
  assert.equal(actOf("run_code"), "script");
  assert.equal(actOf("mcp__foundation__add_section"), "write");
  assert.equal(askText("In the “Foundation” section: make a table"), "make a table");
  assert.deepEqual(assetsIn("a /files/f_0123456789abcdef b /files/f_0123456789abcdef", "/files/nope"), ["/files/f_0123456789abcdef"]);
});

test("formulas are set; prices, code and markup are left alone", () => {
  assert.equal(mathHtml("x^2"), "x<sup>2</sup>");
  assert.match(mathHtml("\\frac{a}{b}"), /^<span class="m-frac"><span>a<\/span><span>b<\/span><\/span>$/);
  assert.equal(mathHtml("\\alpha \\le \\pi"), "α ≤ π");
  assert.equal(mathHtml("<b>"), "&lt;b&gt;", "a formula's own text is escaped");
  const html = agentHtml("The area is $\\pi r^2$ and it costs $5 and $6. Code: `$x$`.");
  assert.match(html, /<span class="m-inline">π r<sup>2<\/sup><\/span>/);
  assert.ok(html.includes("$5 and $6"), "prices stay prices");
  assert.ok(html.includes("$x$"), "code keeps its dollars");
  assert.match(agentHtml("$$E = mc^2$$"), /<span class="m-block">E = mc<sup>2<\/sup><\/span>/);
});

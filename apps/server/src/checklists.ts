/**
 * Checklist cards (2026-12-10; the shape is packages/protocol/src/checklists.ts): rules and checks as a stack of
 * cards, each open, passing, failing or not applicable. Josh: certification "more like checklists and rules than
 * tables". Plan card *primitive-checklist*.
 *
 * - The card is a "checklist" panel with one out port, `rows`, that carries its items as records.
 * - The items are the board's `checklists` map (card id → items), written here alone (boards.ts SERVER_MAPS): a
 *   socket can't forge an item, a state or who set it.
 * - Who added an item and who set its state is the session's (audit.ts actorScope), never the request's.
 * - Every tool goes through runTool (tools.ts): request_id replay, the viewer refusal and the audit row apply.
 *   Removing an item needs confirm and is a tool of its own.
 */

import { z } from "zod";
import {
  boardMaps,
  CHECK_HAZARDS,
  CHECK_KINDS,
  CHECK_STATE_WORD,
  CHECK_STATES,
  CHECKLIST_MAX_ITEMS,
  CHECKLIST_FLOW_H,
  CHECKLIST_FLOW_W,
  CHECKLIST_MODEL_W,
  CHECKLIST_IN,
  CHECKLIST_PORT,
  checklistCounts,
  TABLE_PORT,
  TEST_OPS,
  checklistRecords,
  uid,
  type CheckHazard,
  type CheckItem,
  type ChecklistDoc,
  type ChecklistModel,
  type CheckWhen,
  type StepFor,
  type GridFact,
  type TableDoc,
  STEP_FOR,
  WHEN_HAS,
  whenMet,
  tableFact,
  whenWords,
  checkRowsFrom,
  modelRules,
  type CheckState,
  type CheckWho,
  type PanelDoc,
  type PanelKind,
  type Port,
} from "@foundation/protocol";
import { editBoard, getBoard } from "./boards.ts";
import { actorScope } from "./audit.ts";
import { fill } from "./flows.ts";
import { HttpError } from "./http.ts";
import { isModel } from "./cadfeed.ts";
import { tableRows } from "./machineio.ts";
import type { BoardTool, ToolCtx } from "./tools.ts";

const Str = (n: number) => z.string().trim().max(n);
const httpUrl = z.string().url().max(2000).refine((u) => /^https?:\/\//i.test(u), "an http(s) address");
const whenSchema = z.object({ has: z.enum(WHEN_HAS), name: Str(120).optional(), column: Str(120).optional(), filled: z.boolean().optional(), empty: z.boolean().optional(), model: z.union([z.boolean(), Str(120)]).optional(), rows: z.boolean().optional() });
const itemSchema = z.object({
  kind: z.enum(CHECK_KINDS).default("rule"),
  title: Str(400).min(1),
  detail: Str(4000).optional(),
  applies_to: Str(200).optional(),
  group: Str(120).optional(),
  /** what it guards against: its icon on the card (absent: read off its words) */
  hazard: z.enum(CHECK_HAZARDS).optional(),
  /** where in the standard: "UL 94 §8", "UL 60335-2-40 cl. 22.117" */
  clause: Str(80).optional(),
  source: z.object({ label: Str(200).min(1), url: httpUrl.optional() }).optional(),
  state: z.enum(CHECK_STATES).optional(),
  /** a name for this item within the call, so a test in the same call can say which rule it verifies */
  key: Str(80).optional(),
  /** a test: the rule it verifies (its key in this call, its id on the card, or its title) */
  verifies: Str(400).optional(),
  /** a rule: which of the wired rows it covers */
  scope: z.object({ column: Str(120).min(1), is: z.array(Str(200)).min(1).max(40) }).optional(),
  /** a test: what is checked on each row in its rule's scope */
  test: z.object({ column: Str(120).min(1), op: z.enum(TEST_OPS), value: Str(400).optional() }).optional(),
  /** a next step: what on the grid says it is done (its state is then the grid's, live) */
  when: whenSchema.optional(),
  /** a next step: who it is for */
  for: z.enum(STEP_FOR).optional(),
});
type ItemIn = z.infer<typeof itemSchema>;

/** a test's rule, named by a key in this call, an id on the card or a rule's title */
function ruleFor(ref: string, keys: Map<string, string>, items: readonly CheckItem[]): string {
  const k = keys.get(ref);
  if (k) return k;
  const rules = items.filter((x) => x.kind === "rule");
  const hit = rules.find((x) => x.id === ref) ?? rules.find((x) => x.title.trim().toLowerCase() === ref.trim().toLowerCase());
  if (!hit) throw new HttpError(400, `no rule “${ref.slice(0, 80)}” for a test to verify: name a rule's key in this call, its id or its title`);
  return hit.id;
}

/** the items of one call, made in order: a rule's key is known to the tests after it */
function makeAll(list: ItemIn[], had: readonly CheckItem[], who: CheckWho, now: number): CheckItem[] {
  const keys = new Map<string, string>();
  const out: CheckItem[] = [];
  for (const x of list) {
    const item = made(x, who, now);
    if (x.key) keys.set(x.key, item.id);
    if (item.kind === "check" && x.verifies) item.verifies = ruleFor(x.verifies, keys, [...had, ...out]);
    out.push(item);
  }
  return out;
}

interface Helpers {
  addPanel(ctx: ToolCtx, p: { section?: string; panel: PanelKind; name: string; ports?: Array<Omit<Port, "id"> & { id?: string }>; checks?: ChecklistDoc; w?: number; h?: number }): PanelDoc;
  touch(ctx: ToolCtx, objectId: string | undefined, text: string): void;
}

/** who is acting, as the session says (never the request) */
function acting(ctx: ToolCtx): CheckWho {
  const a = actorScope.getStore();
  if (a?.kind === "person") return { name: a.name, id: a.id ?? ctx.userId, kind: "person" };
  if (a) return { name: a.name, id: null, kind: "agent" };
  return { name: ctx.actor, id: null, kind: ctx.person ? "person" : "agent" };
}

function card(boardId: string, cardId: string): { card: PanelDoc; items: CheckItem[] } {
  const m = boardMaps(getBoard(boardId).doc);
  const o = m.objects.get(cardId);
  if (o?.kind !== "panel" || o.panel !== "checklist") throw new HttpError(404, `no checklist card ${cardId} on this board`);
  return { card: o, items: m.checklists.get(cardId) ?? [] };
}

/** a CAD card on this grid, for a checklist to light its parts in: the rows' column `by` names its bodies */
function modelOf(boardId: string, m: ChecklistModel): ChecklistModel {
  const o = boardMaps(getBoard(boardId).doc).objects.get(m.card);
  const cad = o?.kind === "panel" && o.panel === "file" && (isModel(o.name) || /^model\/|^application\/(sla|step|iges|vnd\.ms-pki\.stl)$/i.test(o.mime ?? ""));
  if (!cad) throw new HttpError(404, `no CAD card ${m.card} on this grid for the model (a STEP, STL, OBJ, GLB or IGES file card)`);
  return { card: m.card, by: m.by };
}
const modelSchema = z.object({ card: z.string().max(120), by: Str(120).min(1) });

function made(i: ItemIn, who: CheckWho, now: number): CheckItem {
  const item: CheckItem = {
    id: uid("chk"),
    kind: i.kind,
    title: i.title,
    detail: i.detail || undefined,
    appliesTo: i.applies_to || undefined,
    group: i.group || undefined,
    hazard: i.hazard,
    clause: i.clause || undefined,
    source: i.source,
    ...(i.kind === "rule" && i.scope ? { scope: { column: i.scope.column, is: i.scope.is } } : {}),
    ...(i.kind === "check" && i.test ? { test: { column: i.test.column, op: i.test.op, ...(i.test.value ? { value: i.test.value } : {}) } } : {}),
    ...(i.kind === "check" && i.when ? { when: stepWhen(i.when) } : {}),
    for: i.for,
    state: i.state ?? "open",
    addedBy: who,
    addedAt: now,
    ...(i.state && i.state !== "open" ? { by: who, at: now } : {}),
  };
  for (const k of Object.keys(item) as Array<keyof CheckItem>) if (item[k] === undefined) delete item[k];
  return item;
}

/** write a card's items (the server's own write) and put them on its `rows` port, then let wired tables follow */
function write(boardId: string, cardId: string, items: CheckItem[]) {
  if (items.length > CHECKLIST_MAX_ITEMS) throw new HttpError(413, `a checklist keeps at most ${CHECKLIST_MAX_ITEMS} items`);
  editBoard(boardId, "agent", (doc) => {
    const m = boardMaps(doc);
    m.checklists.set(cardId, items);
    const o = m.objects.get(cardId) as PanelDoc | undefined;
    const port = o?.ports.find((p) => p.dir === "out" && p.id === CHECKLIST_PORT);
    if (o && port) m.objects.set(cardId, { ...o, outputs: { ...(o.outputs ?? {}), [port.id]: { from: o.name, at: Date.now(), rows: checklistRecords(items) } } });
  });
  fill(boardId);
}

/** wire a table's rows into a checklist's `parts` port (one wire: a second replaces the first) */
function wireRows(ctx: ToolCtx, tableId: string, cardId: string) {
  editBoard(ctx.boardId, "agent", (doc) => {
    const m = boardMaps(doc);
    const o = m.objects.get(cardId) as PanelDoc | undefined;
    if (o && !o.ports.some((p) => p.id === CHECKLIST_IN)) m.objects.set(cardId, { ...o, ports: [{ id: CHECKLIST_IN, name: "parts", dir: "in", type: "rows" }, ...o.ports] });
    for (const [id, l] of m.links.entries()) if (l.to.panel === cardId && l.to.port === CHECKLIST_IN) m.links.delete(id);
    const id = uid("lnk");
    m.links.set(id, { id, from: { panel: tableId, port: TABLE_PORT }, to: { panel: cardId, port: CHECKLIST_IN }, label: "rows", createdBy: ctx.actor });
  });
}

/** a step's condition as kept: only what was said */
function stepWhen(w: CheckWhen): CheckWhen {
  const out: CheckWhen = { has: w.has };
  if (w.name) out.name = w.name;
  if (w.column) out.column = w.column;
  if (w.column && w.filled) out.filled = true;
  if (w.column && w.empty && !w.filled) out.empty = true;
  if (w.model) out.model = typeof w.model === "string" ? w.model : true;
  if (w.rows) out.rows = true;
  return out;
}

/** what is on a grid, as much as a step asks about (protocol `whenMet`): read, never written */
export function gridFacts(boardId: string): GridFact[] {
  const doc = getBoard(boardId).doc;
  const m = boardMaps(doc);
  const fed = new Set([...m.links.values()].filter((l) => l.to.port === CHECKLIST_IN).map((l) => l.to.panel));
  const out: GridFact[] = [];
  for (const o of m.objects.values()) {
    if (o.kind === "table") out.push(tableFact(o.name ?? "", tableRows(doc, o as TableDoc)));
    else if (o.kind === "panel" && o.panel === "checklist") {
      const shown = o.checks?.model && m.objects.get(o.checks.model.card);
      out.push({ kind: "checklist", name: o.name, model: Boolean(shown), modelName: shown ? (shown as { name?: string }).name : undefined, rows: fed.has(o.id) });
    }
    else if (o.kind === "panel" && o.panel === "file" && (isModel(o.name) || /^model\//i.test(o.mime ?? ""))) out.push({ kind: "cad", name: o.name });
    else out.push({ kind: "other", name: (o as { name?: string }).name ?? "" });
  }
  return out;
}

/** the card as an agent reads it: a next step's state is the grid's, said now */
function answer(c: PanelDoc, items: CheckItem[], boardId: string) {
  const facts = items.some((i) => i.when) ? gridFacts(boardId) : null;
  const now = facts ? items.map((i) => (i.when ? { ...i, state: whenMet(i.when, facts) ? ("pass" as const) : ("open" as const), live: true, waits_for: whenWords(i.when) } : i)) : items;
  return { card: c.id, name: c.name, from: c.checks?.from, model: c.checks?.model, items: now, counts: checklistCounts(now) };
}

/**
 * What the checklists that name a CAD card say of its parts, as an agent reads the card: worked out from the rows as
 * they stand, the same way the model shows it to a person (client cad/rules.ts). Reads only.
 */
export function rulesOnModel(boardId: string, cardId: string): Array<{ checklist: string; name: string; parts: Array<{ part: string; is: string; stands: "passes" | "fails" | "not read yet"; fails?: string[] }> }> {
  const doc = getBoard(boardId).doc;
  const m = boardMaps(doc);
  const out: ReturnType<typeof rulesOnModel> = [];
  for (const o of m.objects.values()) {
    if (o.kind !== "panel" || o.panel !== "checklist" || o.checks?.model?.card !== cardId) continue;
    const wire = [...m.links.values()].find((l) => l.to.panel === o.id && l.to.port === CHECKLIST_IN);
    const from = wire && m.objects.get(wire.from.panel);
    const sent = from?.kind === "table" ? tableRows(doc, from as TableDoc) : from?.kind === "panel" ? from.outputs?.[wire!.from.port] : undefined;
    const lit = modelRules([{ items: m.checklists.get(o.id) ?? [], arrived: wire ? checkRowsFrom(sent) : null, by: String(o.checks.model.by) }]);
    out.push({ checklist: o.id, name: o.name, parts: [...lit.values()].map((p) => ({ part: p.name, is: p.label, stands: p.tone === "fail" ? "fails" : p.tone === "pass" ? "passes" : "not read yet", ...(p.fails.length ? { fails: p.fails } : {}) })) });
  }
  return out;
}

export function checklistTools({ addPanel, touch }: Helpers): BoardTool[] {
  return [
    {
      name: "add_checklist",
      description:
        "Make a checklist card: rules and checks as a stack of cards, each open, passing, failing or not applicable, with who checked it. Use it for what must stay true or be verified (certification requirements, compliance rules, naming rules, a release's checks), not a table. Each item: kind (\"rule\" a thing that must stay true, \"check\" a thing to verify), title (one sentence), detail, applies_to (what it covers), group (a heading: a standard, a programme), hazard (what it guards against, its icon: fire for flame ratings, shock for electrical, heat, refrigerant, mechanical, enclosure, marking, emc, material, documents), clause (where in the standard: UL 94 §8), source ({label, url}: the page it was read from). `model` ({card, by}): a CAD card on this grid whose bodies are named by the rows' column `by` (a part number), so picking a rule, a test or a part on the card lights those parts in the model beside it. `from` says where the list came from (an app's card on this grid, a page). Its `rows` port carries the items as records, so it can still be wired into a table. Rules and tests on live rows: pass rows_from (a table's id, e.g. the parts table) to wire its rows into the card's `parts` port; give a rule a scope ({column, is: [values]}: the rows it covers) and a check (shown as a test) a test ({column, op: present | is | one_of | matches | at_least | at_most, value}) and verifies (the rule's key in this call, its id or its title). Each test is then run on every row its rule covers wherever the card is drawn: the card shows each rule splitting into its tests, with how many rows pass and fail, live as the table changes. Next steps for whoever comes next (a person or an agent) are checks with for (person, agent or anyone) and when: what on the grid says the step is done ({has: cad | table | checklist | card, name, column with filled or empty (every row), model (true, or the model card's name), rows}, e.g. {has: \"cad\", name: \"ODU\"}, {has: \"table\", name: \"Registered parts\", column: \"Flame rating\", filled: true} or {has: \"checklist\", model: \"ODU\"}); its state is then the grid's, live: done once the grid has it, open until then, and read_checklist says which and what it waits for. Leave next steps as such a checklist rather than in a message.",
      schema: z.object({
        name: Str(200).min(1),
        section: z.string().max(120).optional(),
        items: z.array(itemSchema).max(CHECKLIST_MAX_ITEMS).default([]),
        from: z.object({ label: Str(200).min(1), card: z.string().max(120).optional(), url: httpUrl.optional() }).optional(),
        rows_from: z.string().max(120).optional().describe("a table (its id) whose rows the rules and tests read: wired into the card's parts port"),
        model: modelSchema.optional().describe("a CAD card (its id) whose bodies are the rows' parts, named by the rows' column `by`"),
        request_id: z.string().optional(),
      }),
      write: true,
      run: async (ctx: ToolCtx, i: { name: string; section?: string; items: ItemIn[]; from?: ChecklistDoc["from"]; rows_from?: string; model?: ChecklistModel }) => {
        const model = i.model ? modelOf(ctx.boardId, i.model) : undefined;
        if (i.rows_from) {
          const src = boardMaps(getBoard(ctx.boardId).doc).objects.get(i.rows_from);
          if (src?.kind !== "table") throw new HttpError(404, `no table ${i.rows_from} on this grid for rows_from`);
        }
        if (i.from?.card) {
          const src = boardMaps(getBoard(ctx.boardId).doc).objects.get(i.from.card);
          if (!src) throw new HttpError(404, `no card ${i.from.card} on this grid for \`from\``);
        }
        // rules splitting into their tests are drawn side by side: a wider, taller card
        const flows = Boolean(i.rows_from) || i.items.some((x) => x.verifies || x.scope || x.test);
        const c = addPanel(ctx, { section: i.section, panel: "checklist", name: i.name, ...(flows || model ? { w: CHECKLIST_FLOW_W + (model ? CHECKLIST_MODEL_W : 0), h: CHECKLIST_FLOW_H } : {}), ports: [
            { id: CHECKLIST_IN, name: "parts", dir: "in", type: "rows" },
            { id: CHECKLIST_PORT, name: "rows", dir: "out", type: "rows" },
          ], ...(i.from || model ? { checks: { ...(i.from ? { from: i.from } : {}), ...(model ? { model } : {}) } } : {}) });
        const who = acting(ctx);
        const now = Date.now();
        const items = makeAll(i.items, [], who, now);
        write(ctx.boardId, c.id, items);
        if (i.rows_from) wireRows(ctx, i.rows_from, c.id);
        touch(ctx, c.id, `made the checklist “${i.name}” (${items.length} item${items.length === 1 ? "" : "s"})`);
        return answer(c, items, ctx.boardId);
      },
    },
    {
      name: "read_checklist",
      description: "Read a checklist card: every rule and check, its state, who set it and when, and the counts.",
      schema: z.object({ card: z.string().max(120) }),
      run: async (ctx: ToolCtx, i: { card: string }) => {
        const { card: c, items } = card(ctx.boardId, i.card);
        return answer(c, items, ctx.boardId);
      },
    },
    {
      name: "add_checklist_items",
      description: "Add rules or checks to a checklist card, at its end (the same item shape as add_checklist).",
      schema: z.object({ card: z.string().max(120), items: z.array(itemSchema).min(1).max(CHECKLIST_MAX_ITEMS), request_id: z.string().optional() }),
      write: true,
      run: async (ctx: ToolCtx, i: { card: string; items: ItemIn[] }) => {
        const { card: c, items: had } = card(ctx.boardId, i.card);
        const who = acting(ctx);
        const now = Date.now();
        const items = [...had, ...makeAll(i.items, had, who, now)];
        write(ctx.boardId, c.id, items);
        touch(ctx, c.id, `added ${i.items.length} item${i.items.length === 1 ? "" : "s"} to “${c.name}”`);
        return answer(c, items, ctx.boardId);
      },
    },
    {
      name: "set_checklist_item",
      description: "Set a rule or check on a checklist card: open, pass, fail or na (doesn't apply), with an optional note; or change its words, its hazard or its clause. Who set it, and when, is recorded as whoever is signed in.",
      schema: z.object({
        card: z.string().max(120),
        item: z.string().max(120),
        state: z.enum(CHECK_STATES).optional(),
        note: Str(400).optional(),
        title: Str(400).min(1).optional(),
        detail: Str(4000).optional(),
        hazard: z.enum(CHECK_HAZARDS).optional(),
        clause: Str(80).optional(),
        when: whenSchema.nullable().optional().describe("a next step: what on the grid says it is done; null: none"),
        for: z.enum(STEP_FOR).optional(),
        request_id: z.string().optional(),
      }),
      write: true,
      run: async (ctx: ToolCtx, i: { card: string; item: string; state?: CheckState; note?: string; title?: string; detail?: string; hazard?: CheckHazard; clause?: string; when?: CheckWhen | null; for?: StepFor }) => {
        const { card: c, items: had } = card(ctx.boardId, i.card);
        const at = had.findIndex((x) => x.id === i.item);
        if (at < 0) throw new HttpError(404, `no item ${i.item} on “${c.name}”`);
        const was = had[at];
        const next: CheckItem = { ...was };
        if (i.title !== undefined) next.title = i.title;
        if (i.detail !== undefined) next.detail = i.detail || undefined;
        if (i.hazard !== undefined) next.hazard = i.hazard;
        if (i.clause !== undefined) next.clause = i.clause || undefined;
        if (i.when !== undefined) next.when = i.when && was.kind === "check" ? stepWhen(i.when) : undefined;
        if (i.for !== undefined) next.for = i.for;
        if (i.state !== undefined || i.note !== undefined) {
          next.state = i.state ?? was.state;
          next.note = i.note || undefined;
          next.by = acting(ctx);
          next.at = Date.now();
        }
        for (const k of Object.keys(next) as Array<keyof CheckItem>) if (next[k] === undefined) delete next[k];
        const items = had.map((x, n) => (n === at ? next : x));
        write(ctx.boardId, c.id, items);
        touch(ctx, c.id, i.state ? `marked “${was.title.slice(0, 60)}” ${CHECK_STATE_WORD[i.state].toLowerCase()}` : `changed “${was.title.slice(0, 60)}”`);
        return { ...answer(c, items, ctx.boardId), item: next };
      },
    },
    {
      name: "set_checklist_model",
      description:
        "Show a checklist's parts in a CAD model: name a CAD card on this grid (model_card) whose bodies are named by the rows' column `by` (a part number; a GLB's node names, a STEP's part names). Picking a rule, a test or a part on the checklist then lights those parts in the model beside it, each labelled with how it stands. model_card null takes the model off.",
      schema: z.object({
        card: z.string().max(120),
        model_card: z.string().max(120).nullable(),
        by: Str(120).min(1).optional(),
        request_id: z.string().optional(),
      }),
      write: true,
      run: async (ctx: ToolCtx, i: { card: string; model_card: string | null; by?: string }) => {
        const { card: c, items } = card(ctx.boardId, i.card);
        if (i.model_card && !i.by) throw new HttpError(400, "say which of the rows' columns names the model's parts (by)");
        const model = i.model_card ? modelOf(ctx.boardId, { card: i.model_card, by: i.by! }) : undefined;
        let next = c;
        editBoard(ctx.boardId, "agent", (doc) => {
          const m = boardMaps(doc);
          const o = m.objects.get(c.id) as PanelDoc | undefined;
          if (!o) return;
          const checks: ChecklistDoc = { ...(o.checks ?? {}) };
          if (model) checks.model = model;
          else delete checks.model;
          // room for the model beside the rules and tests
          const w = model ? Math.max(o.w, CHECKLIST_FLOW_W + CHECKLIST_MODEL_W) : o.w;
          const h = model ? Math.max(o.h, CHECKLIST_FLOW_H) : o.h;
          next = { ...o, w, h, checks };
          m.objects.set(c.id, next);
        });
        touch(ctx, c.id, model ? "showed its parts in a CAD model" : "took its CAD model off");
        return answer(next, items, ctx.boardId);
      },
    },
    {
      name: "remove_checklist_item",
      description: "Take a rule or check off a checklist card. Requires confirm: true.",
      schema: z.object({ card: z.string().max(120), item: z.string().max(120), confirm: z.boolean().optional(), request_id: z.string().optional() }),
      write: true,
      run: async (ctx: ToolCtx, i: { card: string; item: string; confirm?: boolean }) => {
        if (i.confirm !== true) throw new HttpError(400, "Taking an item off a checklist needs confirm: true.");
        const { card: c, items: had } = card(ctx.boardId, i.card);
        const was = had.find((x) => x.id === i.item);
        if (!was) throw new HttpError(404, `no item ${i.item} on “${c.name}”`);
        const items = had.filter((x) => x.id !== i.item);
        write(ctx.boardId, c.id, items);
        touch(ctx, c.id, `took “${was.title.slice(0, 60)}” off “${c.name}”`);
        return answer(c, items, ctx.boardId);
      },
    },
  ] as unknown as BoardTool[];
}

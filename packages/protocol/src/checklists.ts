/**
 * A checklist card (2026-12-10, Josh: "pull out the information for the certification as a stack of rule cards
 * actually and checks that we can use, as a new primitive instead of a table … those are more like checklists and
 * rules than tables"). Plan card *primitive-checklist*.
 *
 * The card is a "checklist" panel: its title and where its items came from (`ChecklistDoc`). Its items are not on
 * the card: they are the board's `checklists` map, card id → `CheckItem[]`, written by the server alone (boards.ts
 * SERVER_MAPS), so who checked a line, and when, is the session's to say (apps/server checklists.ts), never a
 * socket's or a request's. Each item is a rule (a thing that must stay true) or a check (a thing to verify), with
 * where it applies and where it was read from; its state is open, pass, fail or not applicable.
 *
 * Its `rows` port carries the items as records, so the same list can still be wired into a table.
 */

export const CHECK_KINDS = ["rule", "check"] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];
export const CHECK_STATES = ["open", "pass", "fail", "na"] as const;
export type CheckState = (typeof CHECK_STATES)[number];

/** who did something to an item, as the session said */
export interface CheckWho {
  name: string;
  /** the account id of a person; null for an agent */
  id: string | null;
  kind: "person" | "agent";
}

export interface CheckItem {
  id: string;
  kind: CheckKind;
  /** the rule or the check, in a sentence */
  title: string;
  /** more words: what it means, how to verify it */
  detail?: string;
  /** what it applies to: "critical parts", "A7 outdoor unit", "every submission" */
  appliesTo?: string;
  /** a heading it is grouped under on the card ("Naming", "UL 60335-2-40") */
  group?: string;
  /** where it was read from: a page's name and address */
  source?: { label: string; url?: string };
  state: CheckState;
  /** a word on the last state change ("datasheet on file") */
  note?: string;
  /** who set the state, and when (ms); absent while it was never set */
  by?: CheckWho;
  at?: number;
  addedBy: CheckWho;
  addedAt: number;
}

/** what a checklist card says about itself (the items are the board's `checklists` map) */
export interface ChecklistDoc {
  /** where its items came from, when they came from one place: a card on the grid, a page */
  from?: { label: string; card?: string; url?: string };
}

export const CHECKLIST_W = 440;
export const CHECKLIST_H = 600;
/** the out port that carries the items as rows */
export const CHECKLIST_PORT = "rows";
export const CHECKLIST_MAX_ITEMS = 500;

export const CHECK_STATE_WORD: Record<CheckState, string> = { open: "Open", pass: "Passes", fail: "Fails", na: "Doesn't apply" };

export function checklistCounts(items: readonly CheckItem[]): Record<CheckState, number> & { total: number; rules: number; checks: number } {
  const c = { open: 0, pass: 0, fail: 0, na: 0, total: items.length, rules: 0, checks: 0 };
  for (const i of items) {
    c[i.state]++;
    if (i.kind === "rule") c.rules++;
    else c.checks++;
  }
  return c;
}

/** the items by group, in their order; items with no group come first, under "" */
export function checklistGroups(items: readonly CheckItem[]): Array<{ group: string; items: CheckItem[] }> {
  const out = new Map<string, CheckItem[]>();
  for (const i of items) {
    const g = i.group?.trim() ?? "";
    if (!out.has(g)) out.set(g, []);
    out.get(g)!.push(i);
  }
  const groups = [...out.entries()].map(([group, items]) => ({ group, items }));
  return groups.sort((a, b) => (a.group === "" ? -1 : b.group === "" ? 1 : 0));
}

/** the items as records, for the `rows` port and for a table */
export function checklistRecords(items: readonly CheckItem[]): Array<Record<string, string>> {
  return items.map((i) => ({
    Kind: i.kind === "rule" ? "Rule" : "Check",
    Group: i.group ?? "",
    Title: i.title,
    "Applies to": i.appliesTo ?? "",
    State: CHECK_STATE_WORD[i.state],
    "Checked by": i.by?.name ?? "",
    Detail: i.detail ?? "",
    Source: i.source?.label ?? "",
  }));
}

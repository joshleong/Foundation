/** What was read of a session, put together: a page read again joined to what is held, and the rows it shows as. */
import type { CodeItem, CodeTranscript } from "@foundation/protocol";

const same = (a: CodeItem) => `${a.at}|${a.kind}|${a.tool ?? ""}|${a.text.slice(0, 120)}`;
/** the last page read again: what is new goes on at the end, and what was known takes its latest state. A page that shares nothing with what is held has left a gap, and takes its place */
export function joined(held: CodeTranscript, last: CodeTranscript): CodeTranscript {
  const now = new Map(last.items.map((i) => [same(i), i]));
  if (last.items.length && !held.items.some((i) => now.has(same(i)))) return last;
  const had = new Set(held.items.map(same));
  return { ...last, items: [...held.items.map((i) => now.get(same(i)) ?? i), ...last.items.filter((i) => !had.has(same(i)))], before: held.before, sealed: Math.max(held.sealed, last.sealed), plan: last.plan ?? held.plan };
}

export type Shows = "all" | "talk" | "thoughts";
type Row = { is: "item"; item: CodeItem } | { is: "steps"; items: CodeItem[] };
/** what is shown, its steps in a row together */
export function rowsOf(items: readonly CodeItem[], shows: Shows): Row[] {
  const out: Row[] = [];
  for (const item of items) {
    if (shows === "talk" ? item.kind === "tool" || item.kind === "reasoning" : shows === "thoughts" && item.kind !== "reasoning" && item.kind !== "user") continue;
    const last = out[out.length - 1];
    if (item.kind !== "tool") out.push({ is: "item", item });
    else if (last?.is === "steps") last.items.push(item);
    else out.push({ is: "steps", items: [item] });
  }
  return out;
}

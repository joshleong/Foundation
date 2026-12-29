/**
 * The story of a stretch (docs/timeline.md §3): the timeline's events as a person would tell them, in order. A run of
 * the same thing by the same hand is one ("added 4 cards"), what each one is has an icon, and what it can show of
 * itself is only what the reader's own slice, grid and history already hold. Pure: tested in test/story.test.ts.
 */

import * as Y from "yjs";
import { boardMaps, type TakeFrames, type TimelineEvent } from "@foundation/protocol";
import { madeGlyph, type MadeGlyph } from "./logic";

export type EventIcon =
  | "add" | "remove" | "move" | "resize" | "rename" | "edit" | "pile" | "unpile"
  | "section" | "section-remove" | "mode" | "archive" | "restore" | "track"
  | "wire" | "unwire" | "commit"
  | "chat" | "ask" | "answer" | "huddle" | "join" | "leave" | "here"
  | "run" | "seat" | "say" | "tool" | "code" | "terminal" | "prompt" | "voice" | "video" | "other";

const ICONS: Record<string, EventIcon> = {
  "card.add": "add", "card.remove": "remove", "card.move": "move", "card.rename": "rename", "card.edit": "edit",
  "card.pile": "pile", "card.unpile": "unpile",
  "section.add": "section", "section.remove": "section-remove", "section.rename": "rename", "section.move": "move",
  "section.mode": "mode", "section.resize": "resize", "section.archive": "archive", "section.restore": "restore",
  "grid.track": "track", "grid.resize": "resize",
  "wire.add": "wire", "wire.remove": "unwire", "build.commit": "commit",
  "chat.message": "chat", "chat.ask": "ask", "chat.answer": "answer",
  huddle: "huddle", "huddle.join": "join", "huddle.leave": "leave", "person.here": "here",
  "agent.run": "run", "agent.seat": "seat", "agent.say": "say", "agent.tool": "tool", "agent.code": "code",
  terminal: "terminal", prompt: "prompt", "note.audio": "voice", "note.video": "video",
};

/** the icon for what an event is; a kind this reader doesn't know has the plain one */
export function eventIcon(e: Pick<TimelineEvent, "kind" | "data">): EventIcon {
  if (e.kind === "card.place") return e.data?.how === "size" ? "resize" : "move";
  return Object.prototype.hasOwnProperty.call(ICONS, e.kind) ? ICONS[e.kind] : "other";
}

export interface StoryItem {
  /** its first event's id: the same item as more join it */
  id: string;
  at: number;
  icon: EventIcon;
  /** oldest first */
  events: TimelineEvent[];
  /** the event it goes to, and shows */
  lead: TimelineEvent;
  text: string;
}

/** how far apart two of the same thing may be and still be one */
const TOGETHER_MS = 10 * 60_000;
/** the kinds that read as one when they follow each other, and how many of them are said */
const RUNS: Record<string, (n: number) => string> = {
  "card.add": (n) => `added ${n} cards`,
  "card.remove": (n) => `removed ${n} cards`,
  "card.move": (n) => `moved ${n} cards to another section`,
  "card.place": (n) => `arranged ${n} cards`,
  "card.edit": (n) => `edited ${n} cards`,
  "section.add": (n) => `added ${n} sections`,
  "section.move": (n) => `moved ${n} sections`,
  "wire.add": (n) => `made ${n} wires`,
  "wire.remove": (n) => `cut ${n} wires`,
  "agent.tool": (n) => `took ${n} steps behind the scenes`,
  "agent.code": (n) => `ran ${n} scripts`,
};
const who = (e: TimelineEvent) => `${e.actor.kind}|${e.actor.id ?? e.actor.name}|${e.actor.for ?? ""}`;

export function storyOf(events: TimelineEvent[], from = -Infinity, to = Infinity): StoryItem[] {
  const out: StoryItem[] = [];
  // the sections of one huddle are one huddle
  const huddles = new Set<string>();
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    if (e.at < from || e.at > to) continue;
    if (e.kind === "huddle" && e.ref) {
      if (huddles.has(e.ref.id)) continue;
      huddles.add(e.ref.id);
    }
    const last = out.at(-1);
    const say = Object.prototype.hasOwnProperty.call(RUNS, e.kind) ? RUNS[e.kind] : undefined;
    if (say && last && last.lead.kind === e.kind && who(last.lead) === who(e) && !last.lead.withheld === !e.withheld && e.at - last.events.at(-1)!.at <= TOGETHER_MS) {
      last.events.push(e);
      const things = new Set(last.events.map((x) => x.object ?? x.id)).size;
      // the same card again (an edit, then another) is still that card
      if (things > 1) last.text = say(things);
      continue;
    }
    out.push({ id: e.id, at: e.at, icon: eventIcon(e), events: [e], lead: e, text: e.text });
  }
  return out;
}

/** where the playhead is in the story: the last thing that had begun by then (null: now, the last one). -1: before any */
export function storyAt(items: StoryItem[], t: number | null): number {
  if (t === null) return items.length - 1;
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid].at <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** the few items drawn around `i` (a day can hold hundreds): from, to (exclusive) */
export function storyWindow(count: number, i: number, reach = 40): [number, number] {
  const at = Math.max(0, i);
  return [Math.max(0, at - reach), Math.min(count, at + reach)];
}

// ---------- what an item can show ----------

export type StoryLook =
  | { is: "withheld"; words: string }
  | { is: "cards"; cards: Array<{ id: string; glyph: MadeGlyph; name: string; e: TimelineEvent }>; more: number }
  | { is: "pile"; name: string; count: number; id: string; open: boolean }
  | { is: "section"; name: string; mode: "grid" | "flow" | "free"; state: "" | "gone" | "away" }
  | { is: "track"; track: "row" | "column" | "room" }
  | { is: "wire"; from: string; to: string; cut: boolean; ends: [string | null, string | null] }
  | { is: "words"; words: string; of: string }
  | { is: "command"; words: string }
  | { is: "wave"; peaks: number[]; ms: number }
  | { is: "clip"; ms: number }
  | { is: "people"; names: string[] }
  | { is: "drawing" };

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const between = (text: string): [string, string] => {
  const m = /“([^”]*)” to “([^”]*)”/.exec(text);
  return [m?.[1] ?? "", m?.[2] ?? ""];
};

/** what an item shows of itself, from its own facts only (the slice is already this reader's; every field may be junk) */
export function storyLook(s: StoryItem): StoryLook {
  const e = s.lead;
  const d = e.data ?? {};
  if (e.withheld) return { is: "withheld", words: e.withheld };
  if (e.kind === "card.pile" || e.kind === "card.unpile") return { is: "pile", id: e.object ?? "", name: str(d.name), count: Math.min(4, Math.max(2, num(d.count) + (e.kind === "card.pile" ? 1 : 0))), open: e.kind === "card.unpile" };
  if (e.kind.startsWith("card.")) {
    const seen = new Map<string, TimelineEvent>();
    for (const x of s.events) seen.set(x.object ?? x.id, x);
    const cards = [...seen].map(([id, x]) => ({ id, glyph: madeGlyph(x.data?.card, x.data?.name), name: str(x.data?.name), e: x }));
    return { is: "cards", cards: cards.slice(0, 3), more: Math.max(0, cards.length - 3) };
  }
  if (e.kind.startsWith("section.")) {
    const mode = d.mode === "flow" || d.mode === "free" ? d.mode : "grid";
    return { is: "section", name: str(d.name), mode, state: e.kind === "section.remove" ? "gone" : e.kind === "section.archive" ? "away" : "" };
  }
  if (e.kind.startsWith("grid.")) return { is: "track", track: d.track === "row" || d.track === "room" ? d.track : "column" };
  if (e.kind.startsWith("wire.")) {
    const [from, to] = between(e.text);
    return { is: "wire", from, to, cut: e.kind === "wire.remove", ends: [str(d.from) || null, str(d.to) || null] };
  }
  if (e.kind === "huddle") {
    const names = Array.isArray(d.people) ? d.people.filter((p): p is string => typeof p === "string" && !!p) : [];
    return { is: "people", names: names.length ? names : [e.actor.name] };
  }
  if (e.kind === "huddle.join" || e.kind === "huddle.leave" || e.kind === "person.here") return { is: "people", names: [e.actor.name] };
  if (e.kind === "terminal" && str(d.command)) return { is: "command", words: str(d.command).slice(0, 200) };
  if (str(d.body)) return { is: "words", words: str(d.body).slice(0, 240), of: str(d.channelName) };
  const note = d.note && typeof d.note === "object" ? (d.note as Record<string, unknown>) : null;
  if (e.kind === "note.audio") return { is: "wave", ms: num(note?.ms), peaks: Array.isArray(note?.peaks) ? note.peaks.slice(0, 48).map((p) => Math.max(0, Math.min(1, num(p)))) : [] };
  if (e.kind === "note.video") return { is: "clip", ms: num(note?.ms) };
  return { is: "drawing" };
}

/** a note's words as plain ones: its marks taken off, one space between lines kept as lines */
export function plainWords(md: unknown, max = 160): string {
  const t = str(md).slice(0, max * 4)
    .replace(/^\s*(#{1,6}|[-*+]|\d+\.|>)\s+(\[[ x]\]\s+)?/gim, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]{1,3}/g, "")
    .replace(/\n{2,}/g, "\n")
    .trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** how a card that has since gone last looked */
export interface LastLook {
  /** a picture's file */
  src?: string;
  /** a note's words */
  words?: string;
}

/**
 * How cards that aren't on the grid any more last looked, read from the reader's own copy of its history (the take the
 * band already holds): one pass over a document of its own, so the drawn past is never moved and nothing is written.
 */
export function lastLooks(frames: TakeFrames, gone: ReadonlySet<string>): Map<string, LastLook> {
  const out = new Map<string, LastLook>();
  if (!gone.size) return out;
  const doc = new Y.Doc();
  const m = boardMaps(doc);
  const note = (id: string) => {
    const o = m.objects.get(id) as unknown as Record<string, unknown> | undefined;
    if (!o) return;
    if (o.kind === "media" && o.media === "image" && typeof o.src === "string") out.set(id, { src: o.src });
    else if (o.kind === "note") {
      const words = m.noteText.get(id);
      const text = plainWords(words ? String(words) : o.text);
      if (text) out.set(id, { words: text });
    }
  };
  try {
    Y.applyUpdate(doc, frames.base);
    for (const id of gone) note(id);
    const touched = new Set<string>();
    m.objects.observe((ev) => ev.keysChanged.forEach((k) => gone.has(k) && touched.add(k)));
    m.noteText.observeDeep((evs) => evs.forEach((ev) => {
      if (typeof ev.path[0] === "string" && gone.has(ev.path[0])) touched.add(ev.path[0]);
      else if (!ev.path.length) ev.changes.keys.forEach((_, k) => gone.has(k) && touched.add(k));
    }));
    for (const u of frames.updates) {
      Y.applyUpdate(doc, u.update);
      touched.forEach(note);
      touched.clear();
    }
  } catch {
    /* a history that doesn't read shows the kind's drawing */
  }
  doc.destroy();
  return out;
}

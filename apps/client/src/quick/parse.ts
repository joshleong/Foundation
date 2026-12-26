/**
 * What a person says to the grid that needs no agent (2026-12-24, Josh: "super fast agents that respond to voice mode
 * and can collect and animate things around the grid in a very speedy way"). "Put all the notes about pricing in
 * Research", "line these up", "go to Parts", "undo that": read here, in the page, in well under a millisecond, and
 * done at once. Every name must match one thing on this grid; anything it is not sure of is null, and goes to the
 * grid's agents as before. Nothing here removes, sends, spends or makes a thing.
 */

import type { QuickHow, QuickPlan, SectionMode } from "@foundation/protocol";
export type { QuickPlan } from "@foundation/protocol";

export type QuickKind = "note" | "text" | "table" | "map" | "picture" | "video" | "file" | "panel" | "chart" | "model";

export interface QuickCard {
  id: string;
  name: string;
  /** what it says, for "about …" */
  words: string;
  kind: QuickKind;
  section: string;
}
export interface QuickWorld {
  cards: QuickCard[];
  sections: Array<{ id: string; name: string }>;
  /** what "these" and "it" are: the picked card, or what the last command was about */
  these: string[];
  /** where "here" is */
  here: string | null;
}

/** does it change the board? Those wait for the person to finish; the rest may be done as the words come */
export const changesBoard = (p: QuickPlan) => p.do === "gather" || p.do === "tidy" || p.do === "mode" || p.do === "undo";

const KINDS: Array<[RegExp, QuickKind[]]> = [
  [/^(?:notes?|sticky notes?|stickies)$/, ["note"]],
  [/^(?:texts?|text cards?|labels?|titles?)$/, ["text"]],
  [/^(?:tables?|spreadsheets?|sheets?)$/, ["table"]],
  [/^maps?$/, ["map"]],
  [/^(?:pictures?|images?|photos?|pics?)$/, ["picture"]],
  [/^(?:videos?|clips?|films?)$/, ["video"]],
  [/^(?:files?|documents?|docs?|pdfs?)$/, ["file"]],
  [/^(?:charts?|graphs?|plots?)$/, ["chart"]],
  [/^(?:models?|cad(?: models?)?|3d models?|parts? models?)$/, ["model"]],
  [/^(?:panels?|apps?)$/, ["panel"]],
];
const ANY = /^(?:cards?|things?|stuff|objects?|items?|everything|it all)$/;
const THESE = /^(?:these|those|them|this|it|that|(?:these|those|this|that) (?:ones?|cards?|things?|notes?|tables?|pictures?)|the selection|what's picked)$/;

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();
const the = (s: string) => s.replace(/^(?:the|my|our|a|an) /, "");
const stem = (w: string) => (w.length > 3 ? w.replace(/(?:ies)$/, "y").replace(/([^s])s$/, "$1") : w);

/** a word heard one letter off is still the word, if it is long enough to be sure of */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}

/** the one thing with this name, or null: the whole name first, then all of its words, then a letter off */
export function named<T extends { name: string }>(said: string, of: T[]): T | null {
  const want = the(plain(said));
  if (!want) return null;
  const all = of.map((x) => ({ x, name: the(plain(x.name)) })).filter((x) => x.name);
  const words = want.split(" ").map(stem);
  const has = (name: string, same: (a: string, b: string) => boolean) => {
    const parts = name.split(" ").map(stem);
    return words.every((w) => parts.some((p) => same(p, w)));
  };
  for (const test of [(n: string) => n === want, (n: string) => n.split(" ").map(stem).join(" ") === words.join(" "), (n: string) => has(n, (a, b) => a === b), (n: string) => has(n, near)]) {
    const hits = all.filter((c) => test(c.name));
    if (hits.length) return hits.length === 1 ? hits[0].x : null;
  }
  return null;
}

const hereIn = (w: QuickWorld) => w.sections.find((x) => x.id === w.here) ?? null;
/** "here", or a section by its name */
const sectionIn = (said: string, w: QuickWorld) =>
  /^(?:this|it|here|this section|everything here)$/.test(said) ? hereIn(w) : named(said.replace(/ section$/, ""), w.sections);

/** the cards a phrase means, or null when it can't be sure */
function which(said: string, w: QuickWorld): string[] | null {
  let s = said.trim();
  if (THESE.test(s)) return w.these.length ? w.these : null;
  let from = w.cards;
  // "… in Research", "… from Research"
  const inside = /^(.+?) (?:in|from|inside|on) (.+)$/.exec(s);
  const sec = inside && (inside[2] === "here" ? hereIn(w) : named(inside[2], w.sections));
  if (inside && sec) {
    from = from.filter((c) => c.section === sec.id);
    s = inside[1];
  }
  const every = /^(?:all|every|each|both)(?: of)?(?: the)? /.test(s);
  s = the(s.replace(/^(?:all|every|each|both)(?: of)?(?: the)? /, ""));
  const about = /^(.+?) (?:about|on|with|that say|that says|saying|mentioning|called|named) (.+)$/.exec(s);
  const kindOf = (k: string) => (ANY.test(k) ? "any" : KINDS.find(([re]) => re.test(k))?.[1]);
  const kind = kindOf(about?.[1] ?? s);
  if (kind) {
    let hits = kind === "any" ? from : from.filter((c) => kind.includes(c.kind));
    if (about) {
      const topic = plain(about[2]).split(" ").map(stem);
      hits = hits.filter((c) => {
        const said = plain(`${c.name} ${c.words}`).split(" ").map(stem);
        return topic.every((t) => said.some((p) => near(p, t)));
      });
    } else if (!every && !sec && !/s$|everything|stuff/.test(s)) return hits.length === 1 ? [hits[0].id] : null; // "the note": only if there is one
    return hits.length ? hits.map((c) => c.id) : null;
  }
  // one by name ("the pricing note" is the note named pricing), or several: "A, B and C"
  const one = (name: string): string | null => {
    const hit = named(name, from);
    if (hit) return hit.id;
    const tail = /^(.+) (\S+)$/.exec(name);
    const of = tail && kindOf(tail[2]);
    return of ? (named(tail[1], of === "any" ? from : from.filter((c) => of.includes(c.kind)))?.id ?? null) : null;
  };
  const whole = one(s);
  if (whole) return [whole];
  const parts = s.split(/ and |, /).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const ids = parts.map(one);
  return ids.every((x): x is string => !!x) ? [...new Set(ids)] : null;
}

const HOW: Array<[RegExp, QuickHow]> = [
  [/ (?:in|into) (?:a |one )?(?:rows?|line)$| side by side$/, "row"],
  [/ (?:in|into) (?:a |one )?(?:columns?|stack|pile|list)$| on top of each other$/, "column"],
  [/ (?:in|into) (?:a )?grid$| together$/, "pack"],
];

export function parseQuick(text: string, w: QuickWorld): QuickPlan | null {
  const s = plain(text.replace(/,/g, " and "))
    .replace(/ and and /g, " and ")
    .replace(/^(?:(?:and|ok|okay|hey|now|so|um|uh|please|just|foundation|can you|could you|would you|let's|i want you to|i'd like you to) )+/, "")
    .replace(/(?: (?:please|for me|now|thanks|thank you))+$/, "");
  if (!s) return null;
  if (/^(?:undo|undo (?:that|it|this|the last (?:one|thing))|take (?:that|it) back|put (?:it|them|that) back|go back a step)$/.test(s)) return { do: "undo" };
  if (/^(?:fit(?: (?:the )?(?:grid|board|all|everything))?|show (?:me )?(?:the )?(?:whole (?:grid|board|thing)|everything|all)|zoom (?:all the way )?out all)$/.test(s)) return { do: "fit" };
  if (/^(?:zoom in|closer|get closer|bigger)$/.test(s)) return { do: "in" };
  if (/^(?:zoom out|further|further out|back up|smaller)$/.test(s)) return { do: "out" };

  const mode = /^(?:make|turn|switch|set|change) (.+?) (?:(?:in ?to|to|be) )?(?:a |an )?(grid|flow|free)(?: (?:mode|section|layout))?$/.exec(s);
  if (mode) {
    const sec = sectionIn(mode[1], w);
    if (sec) return { do: "mode", section: sec.id, mode: mode[2] as SectionMode };
  }

  const tidy = /^(?:tidy|clean|straighten)(?: up)?(?: (.+?))?(?: up)?$/.exec(s);
  if (tidy) {
    const at = sectionIn(tidy[1] ?? "here", w);
    return at ? { do: "tidy", section: at.id } : null;
  }

  const go = /^(?:show(?: me)?|find|go to|take me to|focus(?: on)?|zoom (?:in )?(?:to|on)|open|look at|jump to) (.+)$/.exec(s);
  if (go) {
    if (THESE.test(go[1]) && w.these.length === 1) return { do: "go", kind: "object", id: w.these[0] };
    const sec = named(go[1].replace(/ section$/, ""), w.sections);
    if (sec) return { do: "go", kind: "section", id: sec.id };
    const ids = which(go[1], w);
    return ids?.length === 1 ? { do: "go", kind: "object", id: ids[0] } : null;
  }

  const act = /^(collect|gather|bring|get|grab|pull|put|move|take|group|line up|lay out|lay|arrange|stack|organize|organise|send|drop) (.+)$/.exec(s);
  if (!act) return null;
  let rest = act[2].replace(/ up$/, "");
  let how: QuickHow | null = act[1] === "line up" ? "row" : act[1] === "stack" ? "column" : null;
  for (const [re, h] of HOW) if (re.test(rest)) {
    rest = rest.replace(re, "");
    how = h;
    break;
  }
  // the last "in", "to" or "here" that names a section is where they go: a card may have one in its own name
  let ids: string[] | null = null;
  let to: string | null = null;
  if (/ (?:over )?here$/.test(rest)) {
    to = hereIn(w)?.id ?? null;
    ids = to ? which(rest.replace(/ (?:over )?here$/, ""), w) : null;
  } else {
    for (const m of [...rest.matchAll(/ (?:in ?to|in|to|onto|under|inside) /g)].reverse()) {
      const sec = named(rest.slice(m.index + m[0].length).replace(/ section$/, ""), w.sections);
      if (!sec) continue;
      // "line up the notes in Research" says which notes, not where to
      if (how && !/^(?:move|bring|send|put|drop|take|pull|get|grab)$/.test(act[1])) break;
      ids = which(rest.slice(0, m.index), w);
      to = sec.id;
      break;
    }
    if (!to) {
      // no place said: they come together where most of them are
      const gathers = how || /^(?:collect|gather|group|bring|pull|arrange|organi[sz]e|lay|lay out)$/.test(act[1]);
      ids = gathers ? which(rest, w) : null;
      if (ids) {
        const at = new Map<string, number>();
        for (const c of w.cards) if (ids.includes(c.id)) at.set(c.section, (at.get(c.section) ?? 0) + 1);
        to = [...at].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      }
    }
  }
  return ids && to ? { do: "gather", moves: [{ ids, to, how: how ?? "pack" }] } : null;
}

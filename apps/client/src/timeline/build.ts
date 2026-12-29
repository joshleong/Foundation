/**
 * Watching a grid being built (docs/timeline.md "Watching a build"), worked out ahead and kept apart from React and
 * the page so it is tested on its own (test/build-watch.test.ts):
 *
 *  - `buildScript`: what is on the grid after each kept change (which cards, sections and wires), and whether a card
 *    is already as it is now, so the live card itself can come on instead of a drawing of it;
 *  - `buildSteps`: who did what and where, in order, from the events this reader was given and nothing else;
 *  - `planShots`: what the camera frames and when;
 *  - `buildCaptions`: who, what and where, in words that stay long enough to read;
 *  - `cameraPath`: how it gets from one frame to the next, at a speed an eye can follow.
 *
 * Who did a thing is the server's to say. A name an outside agent gives itself (`data.as`, `claimed`) is shown as the
 * label it is: "Ada, an agent working for Stage". An event that is held back from this reader is never a step.
 */

import * as Y from "yjs";
import { boardMaps, noteTextOf, tableCellsOf, type CursorSample, type ObjectDoc, type TakeFrames, type TimelineEvent } from "@foundation/protocol";
import { clamp, PACE_TAIL } from "./logic";

// ---------- what is on the grid, change by change ----------

/** a card from this change on: where it is (null: not on the grid), and whether it is as it is now */
export interface CardState {
  k: number;
  section: string | null;
  same: boolean;
}
export interface BuildScript {
  /** how many changes there are: k runs 0 (before the first) to n */
  n: number;
  cards: Map<string, CardState[]>;
  sections: Map<string, Array<{ k: number; there: boolean }>>;
  wires: Map<string, Array<{ k: number; there: boolean }>>;
  /** sections, cards and wires on the grid after each k */
  counts: Array<{ sections: number; cards: number; wires: number }>;
}

/** the state from the last entry at or before k */
export function stateAt<T extends { k: number }>(list: T[] | undefined, k: number): T | undefined {
  if (!list) return undefined;
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].k <= k) lo = mid + 1;
    else hi = mid;
  }
  return list[lo - 1];
}

/** where a card stands, and what the server keeps on it as it runs: neither makes it a different card to look at */
const UNSEEN = new Set(["x", "y", "w", "h", "float", "free", "cell", "z", "bornAt", "side", "pinned", "text", "outputs", "ports", "status", "seenAt", "huddle", "machine", "vm", "remote"]);

function signature(doc: Y.Doc, o: ObjectDoc): string {
  const kept: Record<string, unknown> = {};
  for (const k of Object.keys(o).sort()) if (!UNSEEN.has(k)) kept[k] = (o as unknown as Record<string, unknown>)[k];
  const words = o.kind === "note" ? noteTextOf(doc, o) : o.kind === "table" ? Object.entries(tableCellsOf(doc, o.id)).filter(([, v]) => v !== "").sort(([a], [b]) => (a < b ? -1 : 1)) : null;
  return JSON.stringify([kept, words]);
}

/** Walk the history once. `now` is the live document, read and never written. */
export function buildScript(frames: Pick<TakeFrames, "base" | "updates">, now: Y.Doc): BuildScript {
  const doc = new Y.Doc();
  const live = boardMaps(now);
  const liveSig = new Map<string, string | null>();
  const sameAsNow = (o: ObjectDoc) => {
    let sig = liveSig.get(o.id);
    if (sig === undefined) {
      const there = live.objects.get(o.id);
      liveSig.set(o.id, (sig = there ? signature(now, there) : null));
    }
    return sig !== null && signature(doc, o) === sig;
  };
  const out: BuildScript = { n: frames.updates.length, cards: new Map(), sections: new Map(), wires: new Map(), counts: [] };
  const push = <T extends { k: number }>(map: Map<string, T[]>, id: string, s: T, equal: (a: T) => boolean, absent: boolean) => {
    const list = map.get(id);
    const was = list?.[list.length - 1];
    if (was ? equal(was) : absent) return;
    if (list) list.push(s);
    else map.set(id, [s]);
  };
  const card = (id: string, k: number) => {
    const o = boardMaps(doc).objects.get(id);
    // the document is untrusted: a card that isn't one is not there
    const section = o && typeof o === "object" && typeof o.sectionId === "string" ? o.sectionId : null;
    let same = false;
    try {
      same = !!o && section !== null && sameAsNow(o);
    } catch {
      /* a malformed card is drawn from the past, or not at all */
    }
    push(out.cards, id, { k, section, same }, (a) => a.section === section && a.same === same, section === null);
  };
  const sectionThere = (id: string) => {
    const s = boardMaps(doc).sections.get(id);
    return !!s && typeof s === "object" && !s.archived;
  };
  const section = (id: string, k: number) => {
    const there = sectionThere(id);
    push(out.sections, id, { k, there }, (a) => a.there === there, !there);
  };
  const wire = (id: string, k: number) => {
    const there = boardMaps(doc).links.has(id);
    push(out.wires, id, { k, there }, (a) => a.there === there, !there);
  };
  const count = () => {
    const m = boardMaps(doc);
    let sections = 0;
    let cards = 0;
    for (const id of m.sections.keys()) if (sectionThere(id)) sections++;
    for (const o of m.objects.values()) if (o && typeof o === "object" && sectionThere(o.sectionId)) cards++;
    out.counts.push({ sections, cards, wires: m.links.size });
  };

  Y.applyUpdate(doc, frames.base);
  const m = boardMaps(doc);
  for (const id of m.objects.keys()) card(id, 0);
  for (const id of m.sections.keys()) section(id, 0);
  for (const id of m.links.keys()) wire(id, 0);
  count();
  const cards = new Set<string>();
  const sections = new Set<string>();
  const wires = new Set<string>();
  m.objects.observe((e) => e.keysChanged.forEach((id) => cards.add(id)));
  m.sections.observe((e) => e.keysChanged.forEach((id) => sections.add(id)));
  m.links.observe((e) => e.keysChanged.forEach((id) => wires.add(id)));
  const deep = (map: Y.Map<unknown>) =>
    map.observeDeep((events) => {
      for (const e of events)
        if (e.target === map) (e as Y.YMapEvent<unknown>).keysChanged.forEach((id) => cards.add(id as string));
        else if (typeof e.path[0] === "string") cards.add(e.path[0]);
    });
  deep(m.noteText as unknown as Y.Map<unknown>);
  deep(m.cells as unknown as Y.Map<unknown>);
  frames.updates.forEach((u, i) => {
    Y.applyUpdate(doc, u.update);
    for (const id of cards) card(id, i + 1);
    for (const id of sections) section(id, i + 1);
    for (const id of wires) wire(id, i + 1);
    if (cards.size || sections.size || wires.size) count();
    else out.counts.push(out.counts[i]);
    cards.clear();
    sections.clear();
    wires.clear();
  });
  doc.destroy();
  return out;
}

// ---------- who did what ----------

/** what is shown happening: the changes the document itself made. Tool calls and reads are behind the scenes, and a section moving is only the others making room for a new one */
const STEP_KINDS = new Set(["card.add", "card.remove", "card.move", "card.place", "card.rename", "card.edit", "card.pile", "card.unpile", "section.mode", "section.archive", "section.restore", "section.add", "section.remove", "section.rename", "wire.add", "wire.remove", "note.audio", "note.video"]);

export interface Who {
  /** the same worker, step to step */
  key: string;
  name: string;
  kind: "person" | "agent" | "system";
  /** an agent's: the person it works for */
  for?: string;
}
export interface BuildStep {
  id: string;
  /** which change holds it (the grid after change k shows it), and when that is shown */
  k: number;
  p: number;
  kind: string;
  who: Who;
  section: string | null;
  object?: string;
  /** the kind of card it is about, in the server's word */
  card?: string;
  name?: string;
  text: string;
}
/** a line an agent chose to say about its work */
export interface BuildSay {
  p: number;
  who: Who;
  section: string | null;
  object?: string;
  text: string;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function whoDid(e: TimelineEvent, claims?: Map<string, string>): Who {
  const { kind, name, id } = e.actor;
  // the label an outside agent gives itself: on the event, or on the tool call that made the same card
  const as = kind !== "agent" ? "" : text(e.data?.claimed === true ? e.data.as : undefined) || (e.object ? (claims?.get(`${id ?? name}|${e.object}`) ?? "") : "");
  // an agent that comes back takes a new seat: the same label working for the same person is one worker to look at
  return { key: as ? `agent:${as}|${e.actor.for ?? id ?? name}` : `${kind}:${id ?? name}|`, name: as || name, kind, ...(kind === "agent" && e.actor.for ? { for: e.actor.for } : {}) };
}

/** the labels given on the tool calls this reader may see, by the card each was about */
function claimsOf(events: TimelineEvent[]) {
  const out = new Map<string, string>();
  for (const e of events) {
    if (e.kind !== "agent.tool" || e.withheld || !e.object || e.data?.claimed !== true) continue;
    const as = text(e.data.as);
    const key = `${e.actor.id ?? e.actor.name}|${e.object}`;
    if (as && !out.has(key)) out.set(key, as);
  }
  return out;
}

/** the moments that ask for room: every kept change, and every line an agent said. A change nobody is named for asks for less */
export function buildBeats(events: TimelineEvent[], updates: number[]) {
  const at = shownAt(updates);
  const beats = updates.map((t) => ({ at: t, weight: 0.3 }));
  for (const e of events) {
    if (e.withheld) continue;
    if (e.kind === "agent.say") beats.push({ at: e.at, weight: 1.6 });
    else if (STEP_KINDS.has(e.kind)) beats.push({ at: at(e.at).t, weight: e.actor.kind === "system" ? 0.3 : e.kind === "section.add" ? 1.5 : 1 });
  }
  return beats;
}

/** the change that holds an event: the first kept at or after it (a thinned history keeps the time of its last) */
const shownAt = (updates: number[]) => (at: number) => {
  let lo = 0;
  let hi = updates.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (updates[mid] < at) lo = mid + 1;
    else hi = mid;
  }
  return lo < updates.length ? { k: lo + 1, t: updates[lo] } : { k: updates.length, t: Math.max(at, updates[updates.length - 1] ?? at) };
};

export function buildSteps(events: TimelineEvent[], updates: number[], playAt: (t: number) => number): { steps: BuildStep[]; says: BuildSay[] } {
  const claims = claimsOf(events);
  const at = shownAt(updates);
  const steps: BuildStep[] = [];
  const says: BuildSay[] = [];
  for (const e of events) {
    if (e.withheld) continue;
    if (e.kind === "agent.say") {
      if (text(e.text)) says.push({ p: playAt(e.at), who: whoDid(e, claims), section: e.section, object: e.object, text: text(e.text) });
      continue;
    }
    if (!STEP_KINDS.has(e.kind)) continue;
    const { k, t } = at(e.at);
    steps.push({ id: e.id, k, p: playAt(t), kind: e.kind, who: whoDid(e, claims), section: e.section, object: e.object, card: text(e.data?.card) || undefined, name: text(e.data?.name) || undefined, text: e.text });
  }
  return { steps: steps.sort((a, b) => a.p - b.p), says: says.sort((a, b) => a.p - b.p) };
}

// ---------- the camera ----------

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Shot {
  /** when it is wanted (playing time) */
  p: number;
  rect: Rect;
  /** the sections it holds; none: the whole grid */
  sections: string[];
  /** no closer than this: a section whose cards are drawn small may come nearer than one drawn full size */
  cap: number;
}

/** a frame stands still at least this long, the way there not counted: time to find what is new, and read it */
export const SHOT_HOLD = 3_600;
/** the whole grid stays this long after the first change on it */
export const OPENING = 1_100;
/**
 * The scale at which a card's words are still words (lib/farDetail.ts draws them as bars under 0.56): the zoom times
 * the fit its section draws it at. A frame that holds several sections is never smaller.
 */
export const LEGIBLE = 0.6;
const CLOSEST = 1.5;

const union = (rs: Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};
const pad = (r: Rect, by: number): Rect => ({ x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by });
const inside = (r: Rect, of: Rect) => r.x >= of.x - 1 && r.y >= of.y - 1 && r.x + r.w <= of.x + of.w + 1 && r.y + r.h <= of.y + of.h + 1;

/** how much a step asks the camera to look: the server's own bookkeeping hardly at all */
const pull = (s: BuildStep) => (s.who.kind === "system" ? 0.1 : s.kind === "section.add" ? 1.5 : 1);

/**
 * What to frame, and when, for the whole build at once, so a move is never undone a moment later. It opens and ends
 * on the whole grid. Between, it looks a hold ahead: the busiest section, with the others at work beside it while all
 * of them stay legible in one frame; a section not looked at yet has a little pull of its own, so that with six at work
 * each is seen. It stays where it is while the work does, and sets off early enough to be there when the change comes.
 * A section too large to read whole is framed on the cards being worked on.
 */
export function planShots(steps: BuildStep[], o: { sectionRect: (id: string) => Rect | null; fit?: (id: string) => number; cardRect: (id: string) => Rect | null; whole: Rect; view: { w: number; h: number }; length: number }): Shot[] {
  const fit = (id: string) => clamp(o.fit?.(id) ?? 1, 0.2, 1);
  const capOf = (id: string) => Math.min(CLOSEST, 1.1 / fit(id));
  /** how large the cards of these sections would be drawn */
  const drawn = (r: Rect, ids: string[]) => Math.min(o.view.w / Math.max(1, r.w), o.view.h / Math.max(1, r.h), Math.min(...ids.map(capOf))) * Math.min(...ids.map(fit));
  const seenFrom = (s: Pick<Shot, "rect" | "cap">): View => {
    const scale = Math.min(s.cap, o.view.w / Math.max(1, s.rect.w), o.view.h / Math.max(1, s.rect.h));
    return { x: s.rect.x + s.rect.w / 2, y: s.rect.y + s.rect.h / 2, w: o.view.w / scale };
  };
  const shots: Shot[] = [{ p: 0, rect: o.whole, sections: [], cap: 1 }];
  const seen = new Set<string>();
  const at = steps.flatMap((s) => {
    const rect = s.section ? o.sectionRect(s.section) : null;
    return rect ? [{ s, id: s.section!, rect }] : [];
  });
  let i = 0;
  let next = 0;
  while (i < at.length) {
    const last = shots[shots.length - 1];
    const until = Math.max(next, at[i].s.p) + SHOT_HOLD;
    const near: typeof at = [];
    for (let j = i; j < at.length && at[j].s.p < until; j++) near.push(at[j]);
    i += near.length;
    const busy = new Map<string, number>();
    for (const n of near) busy.set(n.id, (busy.get(n.id) ?? 0) + pull(n.s) * (seen.has(n.id) ? 1 : 1.3));
    const order = [...busy.entries()].sort((a, b) => b[1] - a[1]);
    const total = order.reduce((n, [, w]) => n + w, 0);
    // the busiest section, near enough to read: all of it, or the part being worked on
    const focus = (id: string): Rect => {
      const whole = o.sectionRect(id)!;
      if (drawn(whole, [id]) >= LEGIBLE) return whole;
      const cards = near.flatMap((n) => (n.id === id && n.s.object ? (o.cardRect(n.s.object) ?? []) : []));
      if (!cards.length) return whole;
      const u = pad(union(cards), 80);
      // no closer than its cards at full size, and inside the section where it can be
      const w = Math.min(whole.w, Math.max(u.w, o.view.w / capOf(id)));
      const h = Math.min(whole.h, Math.max(u.h, o.view.h / capOf(id)));
      const r = { x: clamp(u.x + u.w / 2 - w / 2, whole.x, whole.x + whole.w - w), y: clamp(u.y + u.h / 2 - h / 2, whole.y, whole.y + whole.h - h), w, h };
      return drawn(r, [id]) > drawn(whole, [id]) * 1.2 ? r : whole;
    };
    const [busiest] = order[0];
    const want = focus(busiest);
    // stay: what is framed holds the busiest work, and most of the rest
    if (last.sections.includes(busiest) && inside(want, last.rect)) {
      const held = order.reduce((n, [id, w]) => n + (last.sections.includes(id) ? w : 0), 0);
      if (held >= total * 0.5) continue;
    }
    const ids = [busiest];
    let rect = want;
    for (const [id, w] of order.slice(1)) {
      if (w < 0.5) continue;
      const wider = union([rect, focus(id)]);
      if (drawn(wider, [...ids, id]) < LEGIBLE) continue;
      rect = wider;
      ids.push(id);
    }
    const shot = { rect, sections: ids, cap: Math.min(...ids.map(capOf)) };
    const way = cameraPath(seenFrom(last), seenFrom(shot)).ms;
    // the whole grid is seen first, with the first change on it (often every section laid at once): then the camera goes in
    const p = Math.max(next, near[0].s.p - way, shots.length === 1 ? at[0].s.p + OPENING : 0);
    shots.push({ p, ...shot });
    for (const id of ids) seen.add(id);
    next = p + way + SHOT_HOLD;
  }
  // and the whole grid again, once the last change has been seen
  if (shots.length > 1) {
    const p = Math.max(at[at.length - 1].s.p, Math.min(o.length - PACE_TAIL + 1_000, Math.max(next - SHOT_HOLD + 1_200, at[at.length - 1].s.p + 900)));
    // a frame that would only just have been reached gives way to it
    while (shots.length > 1 && shots[shots.length - 1].p > p - 1_500) shots.pop();
    shots.push({ p, rect: o.whole, sections: [], cap: 1 });
  }
  return shots;
}

export function shotAt(shots: Shot[], p: number): Shot {
  return shots[Math.max(0, before(shots, p))];
}

/** what the camera sees: the world point at its middle, and how much of the world is across it */
export interface View {
  x: number;
  y: number;
  w: number;
}

/** screens a second, near enough: how fast the picture may stream past (and a zoom, on the same scale) */
export const CAMERA_SPEED = 0.95;
const RHO = 1.25;

/**
 * The way from one view to another as an eye follows it (van Wijk and Nuij, "Smooth and efficient zooming and
 * panning"): a long move pulls back and comes in again, so the picture streams past at one steady speed however far
 * it goes. `ms` is how long it takes at CAMERA_SPEED, eased in and out.
 */
export function cameraPath(a: View, b: View): { ms: number; at: (k: number) => View } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const r2 = RHO * RHO;
  let S: number;
  let at: (s: number) => View;
  if (d < a.w * 1e-3) {
    S = Math.abs(Math.log(b.w / a.w)) / RHO;
    const dir = b.w < a.w ? -1 : 1;
    at = (s) => ({ x: a.x + dx * (S ? s / S : 1), y: a.y + dy * (S ? s / S : 1), w: a.w * Math.exp(dir * RHO * s) });
  } else {
    const b0 = (b.w * b.w - a.w * a.w + r2 * r2 * d * d) / (2 * a.w * r2 * d);
    const b1 = (b.w * b.w - a.w * a.w - r2 * r2 * d * d) / (2 * b.w * r2 * d);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
    const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
    S = (r1 - r0) / RHO;
    at = (s) => {
      const u = (a.w / (r2 * d)) * (Math.cosh(r0) * Math.tanh(RHO * s + r0) - Math.sinh(r0));
      return { x: a.x + u * dx, y: a.y + u * dy, w: (a.w * Math.cosh(r0)) / Math.cosh(RHO * s + r0) };
    };
  }
  return {
    ms: S < 1e-3 ? 0 : Math.max(600, (S / CAMERA_SPEED) * 1000),
    at: (k) => {
      if (k <= 0) return a;
      if (k >= 1) return b;
      return at(k * k * (3 - 2 * k) * S);
    },
  };
}

// ---------- the words ----------

export interface Caption {
  p: number;
  who: Who;
  /** "added a table “Revenue by year”" */
  what: string;
  /** the section it was in, unless the words already name it */
  section: string | null;
  /** how many steps it stands for */
  n: number;
}

/** a caption stays at least this long */
export const CAPTION_HOLD = 2_000;

/** and gives way to work outside the frame only after this long */
const CAPTION_STAYS = 6_000;

const CARD_WORDS: Record<string, [string, string]> = { note: ["a note", "notes"], table: ["a table", "tables"], map: ["a map", "maps"], image: ["a picture", "pictures"], video: ["a video", "videos"], chart: ["a chart", "charts"], file: ["a file", "files"], node: ["a node", "nodes"] };
const quoted = (s: string | undefined) => (s ? `“${s.length > 48 ? `${s.slice(0, 47)}…` : s}”` : "");

/** several steps by one worker, in one line: the two things that say most ("added 3 notes and drew 2 wires"), ending with the newest named */
export function wordsFor(steps: BuildStep[]): string {
  const last = steps[steps.length - 1];
  if (steps.length === 1 || steps.every((s) => s.text === last.text)) return last.text;
  const adds = steps.filter((s) => s.kind === "card.add");
  const parts: string[] = [];
  const some = (n: number, one: string, many: string) => n && parts.push(n === 1 ? one : many.replace("#", String(n)));
  some(steps.filter((s) => s.kind === "section.add").length, "added a section", "added # sections");
  if (adds.length) {
    const kinds = new Set(adds.map((s) => s.card ?? ""));
    const words = kinds.size === 1 ? CARD_WORDS[[...kinds][0]] : undefined;
    some(adds.length, `added ${words?.[0] ?? "a card"}`, `added # ${words?.[1] ?? "cards"}`);
  }
  some(steps.filter((s) => s.kind === "wire.add").length, "drew a wire", "drew # wires");
  const objects = (kinds: string[]) => new Set(steps.filter((s) => kinds.includes(s.kind)).map((s) => s.object ?? s.id)).size;
  some(objects(["card.edit", "card.rename"]), "edited a card", "edited # cards");
  some(objects(["card.place", "card.move"]), "moved a card", "moved # cards");
  some(steps.filter((s) => s.kind.endsWith(".remove")).length, "removed a thing", "removed # things");
  some(steps.filter((s) => s.kind === "section.rename" || s.kind.startsWith("note.")).length, "changed a section", "changed # sections");
  const said = parts.slice(0, 2).join(" and ");
  const newest = [...steps].reverse().find((s) => s.name)?.name;
  return newest ? `${said}, the last ${quoted(newest)}` : said;
}

/**
 * One line at a time, each up long enough to read. When several work at once the line is the one the camera is on:
 * the busiest in the frame; the rest are named by `workingAt`.
 */
export function buildCaptions(steps: BuildStep[], shots: Shot[]): Caption[] {
  const out: Caption[] = [];
  let i = 0;
  let ready = 0;
  while (i < steps.length) {
    const p = Math.max(ready, steps[i].p);
    const near: BuildStep[] = [];
    while (i < steps.length && steps[i].p < p + CAPTION_HOLD) near.push(steps[i++]);
    const shot = shotAt(shots, p + CAPTION_HOLD / 2);
    const by = new Map<string, { w: number; steps: BuildStep[] }>();
    for (const s of near) {
      const e = by.get(s.who.key) ?? { w: 0, steps: [] };
      e.w += pull(s) * (!shot.sections.length || (s.section && shot.sections.includes(s.section)) ? 12 : 1);
      e.steps.push(s);
      by.set(s.who.key, e);
    }
    const lead = [...by.values()].sort((a, b) => b.w - a.w)[0].steps;
    // nothing in the picture just now, only work elsewhere: the line about what is in the picture stays a little longer
    const shown = out[out.length - 1];
    const framed = (section: string | null) => !shot.sections.length || (!!section && shot.sections.includes(section));
    if (shown && framed(shown.section) && p - shown.p < CAPTION_STAYS && !lead.some((s) => framed(s.section))) continue;
    const last = lead[lead.length - 1];
    const places = new Set(lead.map((s) => s.section));
    const named = lead.length === 1 && (last.kind.startsWith("section.") || last.kind === "card.move");
    out.push({ p, who: last.who, what: wordsFor(lead), section: named || places.size > 1 ? null : last.section, n: lead.length });
    ready = p + CAPTION_HOLD;
  }
  return out;
}

export function captionAt<T extends { p: number }>(list: T[], p: number): T | null {
  return list[before(list, p)] ?? null;
}

/** a line said stays up long enough to read it: about fifteen letters a second, 3 to 9 s */
export const sayMs = (s: string) => clamp((s.length / 15) * 1000 + 800, 3_000, 9_000);

/** a line on the strip: when it goes up, and when it may come down */
export interface SaidLine extends BuildSay {
  until: number;
}
/** how long after it was said a line may still go up */
const SAY_LATE = 3_000;

/**
 * Which of the lines said are shown, one at a time and each up long enough to read: with six agents talking there are
 * more than anyone could read. When the strip is free it takes the line of whoever the caption is about, else one said
 * in the frame, else the newest. The rest are in the grid's timeline, all of them.
 */
export function planSays(says: BuildSay[], captions: Caption[], shots: Shot[]): SaidLine[] {
  const out: SaidLine[] = [];
  let free = 0;
  let i = 0;
  while (i < says.length) {
    const p = Math.max(free, says[i].p);
    while (i < says.length && says[i].p < p - SAY_LATE) i++;
    if (i >= says.length) break;
    if (says[i].p > p) continue;
    const lead = captionAt(captions, p)?.who.key;
    const framed = shotAt(shots, p).sections;
    let best = says[i];
    let rank = -1;
    let j = i;
    for (; j < says.length && says[j].p <= p; j++) {
      const r = (says[j].who.key === lead ? 2 : 0) + (says[j].section && framed.includes(says[j].section!) ? 1 : 0);
      if (r >= rank) [best, rank] = [says[j], r];
    }
    i = j;
    free = p + sayMs(best.text);
    out.push({ ...best, p, until: free });
  }
  return out;
}

export function sayAt(lines: SaidLine[], p: number): SaidLine | null {
  const s = captionAt(lines, p);
  return s && p < s.until ? s : null;
}

/** a worker counts as at work this long after its last step */
export const WORK_LINGERS = 5_000;

/** where an agent stood, as the history kept it: on a card, or at a point of the grid */
export interface Stand {
  p: number;
  name: string;
  card?: string;
  x?: number;
  y?: number;
}
/** the agents' own pointers out of the kept samples, once per place each stood in (people's are not a build's to show) */
export function standsOf(cursors: CursorSample[], playAt: (t: number) => number): Stand[] {
  const last = new Map<string, string>();
  const out: Stand[] = [];
  for (const c of cursors)
    for (const w of c.who) {
      if (!w.a) continue;
      const key = w.t ?? `${w.x},${w.y}`;
      if (last.get(w.n) === key) continue;
      last.set(w.n, key);
      out.push({ p: playAt(c.at), name: w.n, ...(w.t ? { card: w.t } : { x: w.x, y: w.y }) });
    }
  return out;
}

export interface AtWork {
  who: Who;
  section: string | null;
  object?: string;
  /** a point of the grid, when that is all that was kept */
  x?: number;
  y?: number;
  p: number;
}

/** each agent at work at p, at the card or section of its newest step, or where its own pointer went since; the newest last */
export function workingAt(steps: BuildStep[], says: BuildSay[], stands: Stand[], p: number): AtWork[] {
  const out = new Map<string, AtWork>();
  const recent = <T extends { p: number }>(list: T[], fn: (s: T) => void) => {
    for (let i = before(list, p); i >= 0 && list[i].p >= p - WORK_LINGERS; i--) fn(list[i]);
  };
  const put = (w: AtWork) => {
    const had = out.get(w.who.key);
    if (!had || had.p < w.p) out.set(w.who.key, w);
  };
  recent(steps, (s) => s.who.kind === "agent" && s.section && put({ who: s.who, section: s.section, object: s.kind.startsWith("wire.") ? undefined : s.object, p: s.p }));
  recent(says, (s) => s.who.kind === "agent" && s.section && put({ who: s.who, section: s.section, object: s.object, p: s.p }));
  recent(stands, (s) => {
    const had = [...out.values()].find((w) => s.name === w.who.name || s.name.startsWith(`${w.who.name} (`)); // "Ada", or "Ada (Stage's agent)"
    if (had && had.p < s.p) out.set(had.who.key, { ...had, object: s.card, x: s.x, y: s.y, p: s.p });
  });
  return [...out.values()].sort((a, b) => a.p - b.p);
}

/** the last entry at or before p (-1: none) */
function before(list: Array<{ p: number }>, p: number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].p <= p) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** "Ada, an agent working for Stage" · "Kai Moreno" · "Flows" */
export function whoWords(w: Who): string {
  // "Stage's agent" already says whose it is
  if (w.kind !== "agent" || (w.for && w.name === `${w.for}'s agent`)) return w.name;
  return w.for ? `${w.name}, an agent working for ${w.for}` : `${w.name}, an agent`;
}

/** a pause longer than this is not part of the work */
export const BREAK = 30 * 60_000;
/** how long a build was worked on, from when each change was kept: the pauses past BREAK are left out, so one small change
    the next day (a server opening the grid again writes one) does not make a build of minutes one of hours */
export const workedFor = (at: readonly number[]): number =>
  at.reduce((sum, t, i) => (i && t - at[i - 1] <= BREAK ? sum + t - at[i - 1] : sum), 0);

/**
 * The timeline's arithmetic, kept apart from React and the DOM so it is tested on its own (test/timeline.test.ts):
 * a range's bounds, time ↔ x, the ticks under the lanes, how the lanes are laid out and folded, the marks drawn
 * from a slice and which one is under the pointer, what a section's playhead is (following the grid or its own),
 * and what was said around a moment.
 */

import { TIMELINE_KINDS, TIMELINE_LANES, timelineLane, type TimelineEvent, type TimelineLane } from "@foundation/protocol";

export const RANGES = ["hour", "day", "week", "all"] as const;
export type Range = (typeof RANGES)[number];
export const RANGE_NAMES: Record<Range, string> = { hour: "Hour", day: "Day", week: "Week", all: "All" };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const RANGE_MS: Record<Exclude<Range, "all">, number> = { hour: HOUR, day: DAY, week: 7 * DAY };

/** the least a window shows: a grid a few seconds old still reads as a stretch of time, not a point (more would be mostly unknown) */
export const MIN_SPAN = 5_000;
/** the most of the width "nothing is known" (before keeping began) may take */
export const MAX_UNKNOWN = 0.12;
/** "All" starts a little before keeping began, so "History begins" has room to say so */
export const LEAD = 0.05;

const known = (start: number | null | undefined, now: number) => (typeof start === "number" && start > 0 && start < now ? start : null);

/**
 * What a range shows, fitted to what exists. The last hour, day or week up to now; everything since keeping began
 * (with a small lead-in before it). A window that would begin before keeping began gives the unknown part at most
 * MAX_UNKNOWN of the width, so a young grid's marks spread over the bar instead of crowding its right edge. Never
 * less than MIN_SPAN.
 */
export function rangeBounds(range: Range, now: number, start?: number | null): { from: number; to: number } {
  const s = known(start, now);
  if (range === "all") {
    if (s === null) return { from: now - DAY, to: now };
    const age = now - s;
    const from = Math.min(s - Math.max(1_000, age * LEAD), now - MIN_SPAN);
    return { from, to: now };
  }
  let from = now - RANGE_MS[range];
  if (s !== null && from < s) {
    // the unknown share (s − from) / (now − from) ≤ MAX_UNKNOWN
    const floor = s - ((now - s) * MAX_UNKNOWN) / (1 - MAX_UNKNOWN);
    from = Math.max(from, Math.min(floor, now - MIN_SPAN));
  }
  return { from, to: now };
}

/** the window is narrower than the range's name says (a young grid): how much it does show */
export function rangeClipped(range: Range, from: number, to: number): boolean {
  return range !== "all" && to - from < RANGE_MS[range] - 1000;
}

/** the range a timeline opens on: the smallest that holds the grid's whole history (All for a grid younger than an hour) */
export function openingRange(now: number, start?: number | null): Range {
  const s = known(start, now);
  if (s === null) return "day";
  const age = now - s;
  if (age <= HOUR) return "all";
  if (age <= DAY) return "day";
  if (age <= RANGE_MS.week) return "week";
  return "all";
}

/** a span in words: "12 min", "3 h", "2 days" */
export function spanWords(ms: number): string {
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / 60_000))} min`;
  if (ms < 2 * DAY) return `${Math.round(ms / HOUR)} h`;
  return `${Math.round(ms / DAY)} days`;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** a time's x in a track `w` wide drawing from..to */
export function xOf(t: number, from: number, to: number, w: number): number {
  return ((t - from) / Math.max(1, to - from)) * w;
}
/** the time at x (clamped to the track) */
export function tOf(x: number, from: number, to: number, w: number): number {
  return from + clamp(x / Math.max(1, w), 0, 1) * (to - from);
}

/** where a playhead may go: not before keeping began, not past now */
export function clampT(t: number, from: number, to: number, start?: number | null): number {
  return clamp(t, Math.max(from, start ?? from), to);
}

/** an arrow key's step: a minute on an hour, a quarter on a day, two hours on a week, a hundredth of everything */
export function stepMs(range: Range, span: number, big = false): number {
  const s = range === "hour" ? 60_000 : range === "day" ? 15 * 60_000 : range === "week" ? 2 * HOUR : Math.max(60_000, Math.round(span / 100));
  return big ? s * 4 : s;
}

/**
 * Playing covers the visible range in a minute at 1× (an hour plays at a minute a second, a week at nearly three
 * hours a second): the range is what the person chose to look at, so it sets the pace.
 */
export function playRate(span: number, speed: number): number {
  return (span / 60_000) * speed;
}
export const SPEEDS = [1, 2, 4] as const;

// ---------- the pace of a build ----------

/** how long "Watch the build" plays, in minutes */
export const BUILD_MINUTES = [1, 3, 5] as const;
/** the whole grid, before the first change and after the last, in ms of playing */
export const PACE_LEAD = 2_400;
export const PACE_TAIL = 4_200;
/** a change is never held longer than this: a short build ends sooner than the length chosen */
export const MAX_BEAT = 2_600;
/** the quiet that asks for a whole beat; more asks for no more */
const QUIET_FULL = 60_000;

/** a moment something changed, and how much room it asks for against an ordinary change (1) */
export interface Beat {
  at: number;
  weight?: number;
}

/** playing time ↔ board time, both ways, strictly forwards */
export interface Pace {
  /** how long it plays, ms */
  length: number;
  /** each moment something changed (board time) and when it is shown (playing time), in order */
  beats: Array<{ at: number; p: number }>;
  boardAt: (p: number) => number;
  playAt: (t: number) => number;
}

/**
 * How far through a build the playing is, `dt` ms later. It keeps to the clock: a slow frame shows several changes at
 * once and the build takes no longer. Only a long stop (a window put away) is not caught up.
 */
export const playOn = (pace: Pace, p: number, dt: number, speed = 1) => Math.min(pace.length, p + clamp(dt, 0, 2_000) * speed);

/**
 * How a build is watched (docs/timeline.md "Watching a build"). Playing at the clock's pace, an hour with long pauses
 * is nothing and then a flash. Here every moment something changed gets room of its own, by its weight, and the quiet
 * after it adds at most as much again: a pause reads as a pause, an hour of it as a beat. The whole is scaled to
 * `length`. Nothing is skipped or reordered: the map is made of straight pieces, each going forwards, and each change
 * is shown exactly at its own beat.
 */
export function buildPace(input: Beat[], opts: { length: number; from?: number; to?: number }): Pace {
  const weights = new Map<number, number>();
  for (const b of input) if (Number.isFinite(b.at)) weights.set(b.at, Math.max(weights.get(b.at) ?? 0, clamp(b.weight ?? 1, 0.05, 4)));
  const at = [...weights.keys()].sort((a, b) => a - b);
  const first = at[0] ?? opts.from ?? 0;
  const last = at[at.length - 1] ?? opts.to ?? first;
  const from = Math.min(opts.from ?? first - 1, first - 1);
  const to = Math.max(opts.to ?? last + 1, last + 1);
  // the ends take at most a fifth of a short length each
  const lead = Math.min(PACE_LEAD, opts.length / 5);
  const tail = Math.min(PACE_TAIL, opts.length / 5);
  const asks = at.slice(0, -1).map((t, i) => weights.get(t)! * (1 + Math.min(1, Math.log1p((at[i + 1] - t) / 1000) / Math.log1p(QUIET_FULL / 1000))));
  const sum = asks.reduce((a, b) => a + b, 0);
  const scale = sum ? Math.min(MAX_BEAT / 2, Math.max(0, opts.length - lead - tail) / sum) : 0;
  const knots: Array<{ p: number; t: number }> = [{ p: 0, t: from }];
  let p = lead;
  at.forEach((t, i) => {
    knots.push({ p, t });
    p += (asks[i] ?? 0) * scale;
  });
  const end = (at.length ? knots[knots.length - 1].p : lead) + tail;
  knots.push({ p: end, t: to });
  const between = (v: number, key: "p" | "t", other: "p" | "t") => {
    if (v <= knots[0][key]) return knots[0][other];
    if (v >= knots[knots.length - 1][key]) return knots[knots.length - 1][other];
    let lo = 0;
    let hi = knots.length - 1;
    // the last knot at or before v
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (knots[mid][key] <= v) lo = mid;
      else hi = mid;
    }
    const a = knots[lo];
    const b = knots[hi];
    const span = b[key] - a[key];
    return span > 0 ? a[other] + ((v - a[key]) / span) * (b[other] - a[other]) : a[other];
  };
  return {
    length: end,
    beats: knots.slice(1, -1).map((k) => ({ at: k.t, p: k.p })),
    boardAt: (x) => between(x, "p", "t"),
    playAt: (t) => between(t, "t", "p"),
  };
}

/** ticks along the axis: a nice interval that leaves about 90 px between labels */
const STEPS = [1_000, 2_000, 5_000, 10_000, 15_000, 30_000, 60_000, 2 * 60_000, 5 * 60_000, 10 * 60_000, 15 * 60_000, 30 * 60_000, HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY, 30 * DAY, 90 * DAY, 365 * DAY];
export function ticks(from: number, to: number, w: number, minGap = 90): Array<{ t: number; x: number; day: boolean }> {
  const span = Math.max(1, to - from);
  const want = (span / Math.max(1, w)) * minGap;
  const step = STEPS.find((s) => s >= want) ?? STEPS[STEPS.length - 1];
  const out: Array<{ t: number; x: number; day: boolean }> = [];
  // align to the local clock: a tick at 14:00, not at 13:47
  const offset = new Date(from).getTimezoneOffset() * 60_000;
  let t = Math.ceil((from - offset) / step) * step + offset;
  if (step >= DAY) {
    const d = new Date(from);
    d.setHours(0, 0, 0, 0);
    t = d.getTime();
    while (t < from) t += step;
  }
  for (; t <= to && out.length < 200; t += step) {
    const local = new Date(t);
    out.push({ t, x: xOf(t, from, to, w), day: local.getHours() === 0 && local.getMinutes() === 0 && local.getSeconds() === 0 });
  }
  return out;
}

/** a tick's label: the time on a short range, the day on a long one */
export function tickLabel(t: number, from: number, to: number): string {
  const d = new Date(t);
  if (to - from > 2 * DAY) return d.toLocaleDateString([], { weekday: "short", day: "numeric" });
  if (d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0) return d.toLocaleDateString([], { weekday: "short", day: "numeric" });
  // a few minutes across: the seconds are what tell the ticks apart
  if (to - from <= 10 * 60_000 && d.getSeconds() !== 0) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

/** the moment in words: "Now", "14:32" today, "Tue 24 Nov, 14:32" another day */
export function whenWords(t: number | null, now = Date.now()): string {
  if (t === null) return "Now";
  const d = new Date(t);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  const same = new Date(now).toDateString() === d.toDateString();
  if (same) return `Today, ${time}`;
  return `${d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })}, ${time}`;
}

// ---------- lanes ----------

/** Only the server's projection of a readable message can name a conversation. */
export function messageSource(e: TimelineEvent) {
  if (e.kind !== "chat.message" || e.withheld || e.ref?.type !== "chat" || !e.ref.within) return null;
  const { channelName, seq, root } = e.data ?? {};
  if (typeof channelName !== "string" || !channelName.trim() || typeof seq !== "number" || !Number.isSafeInteger(seq)) return null;
  return { name: channelName, channel: e.ref.within, at: seq, thread: typeof root === "string" ? root : null };
}

export type TimelineFilter = "" | TimelineLane | `channel:${string}`;

/** The menu is always built from the full slice, including while one channel is selected. */
export function timelineOptions(events: TimelineEvent[]) {
  const lanes = new Set<TimelineLane>();
  const channels = new Map<string, string>();
  for (const e of events) {
    lanes.add(timelineLane(e.kind));
    const source = messageSource(e);
    if (source) channels.set(source.channel, source.name);
  }
  return { lanes: TIMELINE_LANES.filter(l => lanes.has(l)), channels: [...channels].sort((a, b) => a[1].localeCompare(b[1])) };
}

export function matchingEvents(events: TimelineEvent[], filter: TimelineFilter) {
  if (!filter) return events;
  if (filter.startsWith("channel:")) {
    const id = filter.slice("channel:".length);
    return events.filter(e => messageSource(e)?.channel === id);
  }
  return events.filter(e => timelineLane(e.kind) === filter);
}

/** The server sorts by time. Keep a bounded set of previews around the playhead, including at Now. */
export function aroundPlayhead<T extends { at: number }>(events: T[], t: number, limit = 12) {
  if (events.length <= limit) return events;
  let lo = 0, hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (events[mid].at <= t) lo = mid + 1;
    else hi = mid;
  }
  const start = Math.max(0, Math.min(lo - Math.ceil(limit / 2), events.length - limit));
  return events.slice(start, start + limit);
}

export interface LaneBox {
  lane: TimelineLane;
  y: number;
  h: number;
  /** nothing in range: drawn as a line */
  empty: boolean;
}

/**
 * The lanes top to bottom: a lane with something in range gets `row` px, an empty one folds to `line` px. Compact
 * (a short window, or a section's bar): everything in `rows` rows, the open work (people, agents, behind the
 * scenes) in the first and what was made and said (changes, chat, notes) in the second.
 */
export function layoutLanes(events: TimelineEvent[], opts: { row?: number; line?: number; gap?: number; rows?: 0 | 1 | 2; tall?: number; hideEmpty?: boolean } = {}): { lanes: LaneBox[]; height: number } {
  const row = opts.row ?? 16;
  const line = opts.line ?? 5;
  const gap = opts.gap ?? 3;
  // the lanes that carry faces and what was made (people, agents, behind the scenes, changes) take `tall` px when they have something
  const tall = opts.tall ?? row;
  const has = new Set(events.map((e) => timelineLane(e.kind)));
  if (opts.rows === 1 || opts.rows === 2) {
    const rows = opts.rows;
    const lanes = TIMELINE_LANES.map((lane, i) => {
      const r = rows === 1 ? 0 : i < 3 ? 0 : 1;
      return { lane, y: r * (row + gap), h: row, empty: !has.has(lane) };
    });
    return { lanes, height: rows * row + (rows - 1) * gap };
  }
  let y = 0;
  const lanes = TIMELINE_LANES.filter(lane => !opts.hideEmpty || has.has(lane)).map((lane) => {
    const empty = !has.has(lane);
    const h = empty ? line : FACE_LANES.has(lane) ? tall : row;
    const box = { lane, y, h, empty };
    y += h + gap;
    return box;
  });
  return { lanes, height: Math.max(0, y - gap) };
}

export type MarkShape = "span" | "tick" | "note" | "hollow";
export interface Mark {
  id: string;
  lane: TimelineLane;
  shape: MarkShape;
  /** px, in the track */
  x0: number;
  x1: number;
  y: number;
  h: number;
  /** how it's coloured: a person (their colour), an agent (violet), ink, or a removal (dim) */
  tone: "person" | "agent" | "ink" | "dim";
  color?: string;
  event: TimelineEvent;
}

const isSpan = (kind: string) => (TIMELINE_KINDS as Record<string, { span: boolean }>)[kind]?.span ?? false;

/** the marks for a slice in a track `w` wide, laid out by `lanes` (events outside from..to are left out) */
export function marksOf(events: TimelineEvent[], lanes: LaneBox[], from: number, to: number, w: number, now: number): Mark[] {
  const box = new Map(lanes.map((l) => [l.lane, l]));
  const out: Mark[] = [];
  for (const e of events) {
    const lane = timelineLane(e.kind);
    const l = box.get(lane);
    if (!l) continue;
    const end = isSpan(e.kind) ? (e.end ?? now) : e.at;
    if (end < from || e.at > to) continue;
    const x0 = xOf(Math.max(from, e.at), from, to, w);
    const x1 = Math.max(x0 + 2, xOf(Math.min(to, end), from, to, w));
    const agent = e.actor.kind === "agent";
    const tone: Mark["tone"] = agent ? "agent" : e.kind === "card.remove" || e.kind === "section.remove" || e.kind === "wire.remove" ? "dim" : e.actor.kind === "person" && (lane === "people" || lane === "chat") ? "person" : "ink";
    const shape: MarkShape = lane === "behind" ? "hollow" : lane === "notes" ? "note" : isSpan(e.kind) ? "span" : "tick";
    out.push({ id: e.id, lane, shape, x0, x1: shape === "span" || (shape === "hollow" && isSpan(e.kind)) ? x1 : x0, y: l.y, h: l.h, tone, color: e.actor.color, event: e });
  }
  return out;
}

/**
 * The mark under (x, y): the nearest instant within `tol` px in the lane under y, else a span that covers x.
 * Instants win over spans, so a message inside a long visit is still found.
 */
export function hitMark(marks: Mark[], x: number, y: number, tol = 6): Mark | null {
  let best: Mark | null = null;
  let bestD = Infinity;
  let span: Mark | null = null;
  for (const m of marks) {
    if (y < m.y - 2 || y > m.y + m.h + 2) continue;
    if (m.x1 > m.x0 + 2) {
      if (x >= m.x0 - 2 && x <= m.x1 + 2 && (!span || m.x1 - m.x0 < span.x1 - span.x0)) span = m;
      continue;
    }
    const d = Math.abs(m.x0 - x);
    if (d <= tol && d < bestD) {
      best = m;
      bestD = d;
    }
  }
  return best ?? span;
}

// ---------- who, and what was made (2026-12-12, Josh: "smaller version of the assets that are created in the timeline or icons … people who show up and collaborate") ----------

/** the lanes whose marks carry a face or a made-chip over the canvas: they are drawn taller */
export const FACE_LANES: ReadonlySet<TimelineLane> = new Set<TimelineLane>(["people", "agents", "behind", "changes"]);

/** a face or a made-chip drawn over the lanes: where its box is in the track, and what it stands for */
export interface Overlay {
  key: string;
  kind: "face" | "made" | "conversation";
  lane: TimelineLane;
  /** px, in the track: its box */
  x: number;
  y: number;
  size: number;
  event: TimelineEvent;
  /** marks folded into this one because there was no room for their own (thinned) */
  hidden: number;
  /** a made-chip's drawing */
  glyph?: MadeGlyph;
  /** Space to name a channel without obscuring the next mark. */
  label?: { name: string; width: number };
}

const actorKey = (e: TimelineEvent) => `${e.actor.kind}:${e.actor.id ?? e.actor.name}`;

/**
 * A face at the start of each person's or agent's span or cluster (People, Agents, Behind the scenes), thinned so
 * no two overlap: a mark of the same actor closer than a face to the last one (four faces behind the scenes, where a
 * run is a spray of steps) joins its cluster; any other that would overlap is counted into the face before it
 * (`hidden`), never drawn on top of it.
 */
export function faceOverlays(marks: Mark[], size = 18, gap = 3, width = Infinity): Overlay[] {
  const out: Overlay[] = [];
  for (const lane of ["people", "agents", "behind"] as const) {
    const ms = marks.filter((m) => m.lane === lane).sort((a, b) => a.x0 - b.x0);
    const near = lane === "behind" ? size * 4 : size;
    const lastOf = new Map<string, number>();
    let right = -Infinity;
    let prev: Overlay | null = null;
    for (const m of ms) {
      const who = actorKey(m.event);
      const last = lastOf.get(who);
      lastOf.set(who, Math.max(m.x1, m.x0));
      // the same person or agent again, within a face of where they were: one cluster, one face
      if (last !== undefined && m.x0 - last < near) continue;
      // a span's face stands at its start; an instant's is centred on it (and stands in for its mark)
      const x = clamp(m.x1 > m.x0 + 2 ? m.x0 : m.x0 - size / 2, 0, Math.max(0, width - size));
      if (x < right + gap) {
        if (prev) prev.hidden++;
        continue;
      }
      prev = { key: `f:${m.id}`, kind: "face", lane, x, y: m.y + (m.h - size) / 2, size, event: m.event, hidden: 0 };
      out.push(prev);
      right = x + size;
    }
  }
  return out;
}

/** what was made (`card.add` in Changes) as small chips centred on their mark, thinned by width the same way */
export function madeOverlays(marks: Mark[], w: number, size = 18, gap = 3): Overlay[] {
  return chipOverlays(marks, "changes", w, size, gap);
}

/** A conversation or recording gets the same bounded space as a card. Keep spans visible underneath. */
export function chipOverlays(marks: Mark[], lane: "changes" | "chat" | "notes", w: number, size = 20, gap = 3): Overlay[] {
  const out: Overlay[] = [];
  const ms = marks.filter(m => m.lane === lane && (lane !== "changes" || m.event.kind === "card.add")).sort((a, b) => a.x0 - b.x0);
  let right = -Infinity;
  let prev: Overlay | null = null;
  for (const [i, m] of ms.entries()) {
    const x = clamp(m.x0 - size / 2, 0, Math.max(0, w - size));
    if (x < right + gap) {
      if (prev) prev.hidden++;
      continue;
    }
    const { data, kind } = m.event;
    const glyph = lane === "changes" ? madeGlyph(data?.card, data?.name)
      : lane === "notes" ? (kind === "note.video" ? "video" : "sound")
      : kind === "huddle" ? "video" : "chat";
    prev = { key: `m:${m.id}`, kind: lane === "changes" ? "made" : "conversation", lane, x, y: m.y + (m.h - size) / 2, size, event: m.event, hidden: 0, glyph };
    const source = messageSource(m.event);
    if (source) {
      const room = Math.min(w, (ms[i + 1]?.x0 ?? Infinity) - size / 2 - gap) - x;
      if (room >= 64) prev.label = { name: source.name, width: Math.min(room, 132, 12 + source.name.length * 7) };
    }
    out.push(prev);
    right = x + size;
  }
  return out;
}

/** the face or chip under (x, y), if any */
export function hitOverlay(items: Overlay[], x: number, y: number, pad = 1): Overlay | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const o = items[i];
    if (x >= o.x - pad && x <= o.x + (o.label?.width ?? o.size) + pad && y >= o.y - pad && y <= o.y + o.size + pad) return o;
  }
  return null;
}

export type MadeGlyph = "note" | "table" | "picture" | "video" | "sound" | "map" | "chat" | "cad" | "doc" | "file" | "link" | "app" | "machine" | "agent" | "grid" | "card";
const CAD = /\.(3mf|stl|step|stp|obj|f3d|iges|igs|glb|gltf|ply|dxf|scad)$/i;
const PIC = /\.(png|jpe?g|gif|webp|avif|svg|heic)$/i;
const DOC = /\.(pdf|docx?|txt|md|csv|xlsx?)$/i;

/** the small drawing for a card that was made, from the server's word for its kind (and a file's name) */
export function madeGlyph(card: unknown, name: unknown): MadeGlyph {
  const k = typeof card === "string" ? card : "";
  const n = typeof name === "string" ? name : "";
  if (k === "note" || k === "table" || k === "map" || k === "link" || k === "app" || k === "machine" || k === "grid") return k;
  if (k === "image") return "picture";
  if (k === "video" || k === "video note") return "video";
  if (k === "audio" || k === "audio note") return "sound";
  if (k === "chat" || k === "huddle") return "chat";
  if (k === "agent" || k === "ask") return "agent";
  if (k === "cad") return "cad";
  if (k === "file") return CAD.test(n) ? "cad" : PIC.test(n) ? "picture" : DOC.test(n) ? "doc" : "file";
  return "card";
}

/** the event before or after t (null: now) that Step goes to; past the last, now (null) */
export function stepEvent(events: TimelineEvent[], t: number | null, dir: -1 | 1, from: number, to: number): number | null | undefined {
  const at = t ?? to;
  let best: number | undefined;
  for (const e of events) {
    if (e.at < from || e.at > to) continue;
    if (dir < 0 ? e.at < at - 250 && (best === undefined || e.at > best) : e.at > at + 250 && (best === undefined || e.at < best)) best = e.at;
  }
  if (best === undefined) return dir > 0 && t !== null ? null : undefined;
  return best;
}

/** changes per step, scaled 0..1 against the busiest step (the track's texture) */
export function densityLevels(density: number[]): number[] {
  const max = Math.max(0, ...density);
  return max ? density.map((d) => Math.sqrt(d / max)) : density.map(() => 0);
}

// ---------- following the grid ----------

/**
 * The moment a section shows. A section whose own bar was scrubbed while the grid's was open is detached: it keeps
 * its own playhead. Otherwise it follows the grid's when the grid's is open, and its own when it is alone.
 * null is now.
 */
export function sectionMoment(s: { gridOpen: boolean; gridT: number | null; sectionOpen: boolean; sectionT: number | null; detached: boolean }): { t: number | null; source: "grid" | "section" | null } {
  if (s.sectionOpen && (s.detached || !s.gridOpen)) return { t: s.sectionT, source: s.sectionT === null ? null : "section" };
  if (s.gridOpen) return { t: s.gridT, source: s.gridT === null ? null : "grid" };
  return { t: null, source: null };
}

// ---------- the moment ----------

export interface Said {
  id: string;
  at: number;
  end?: number | null;
  kind: string;
  who: string;
  agent: boolean;
  body: string | null;
  text: string;
  withheld?: string;
  event: TimelineEvent;
}

/** what was said and the notes left within `window` ms of t (oldest first), and the one nearest t */
export function momentAround(events: TimelineEvent[], t: number, window = 30 * 60_000, latestMeeting = false, limit = Infinity) {
  const said: Said[] = [];
  const notes: TimelineEvent[] = [];
  // The lanes describe each section visit. The conversation and recording
  // belong to one session, even if the portal moved during the meeting.
  const meetings = new Set<string>();
  let latest: TimelineEvent | undefined;
  if (latestMeeting) {
    for (const e of events) {
      if (e.kind !== "huddle" || e.ref?.type !== "huddle" || e.withheld || !e.end || e.data?.endedAt === null) continue;
      if (!latest || e.end > latest.end!) latest = e;
    }
  }
  for (let e of events) {
    const lane = timelineLane(e.kind);
    const near = Math.abs(e.at - t) <= window || (isSpan(e.kind) && e.at <= t && (e.end ?? Infinity) >= t);
    if (!near && e !== latest) continue;
    if (e.kind === "huddle" && e.ref?.type === "huddle" && !e.withheld) {
      if (meetings.has(e.ref.id)) continue;
      meetings.add(e.ref.id);
      if (typeof e.data?.startedAt === "number" && typeof e.data.endedAt === "number") {
        e = { ...e, at: e.data.startedAt, end: e.data.endedAt };
      }
    }
    if (lane === "chat") {
      const body = typeof e.data?.body === "string" ? (e.data.body as string) : null;
      said.push({ id: e.id, at: e.at, end: isSpan(e.kind) ? e.end ?? e.at : undefined, kind: e.kind, who: e.actor.name, agent: e.actor.kind === "agent", body, text: e.text, withheld: e.withheld, event: e });
    } else if (lane === "notes") notes.push(e);
  }
  said.sort((a, b) => a.at - b.at);
  notes.sort((a, b) => a.at - b.at);
  const messages = aroundPlayhead(said, t, limit);
  const recordings = aroundPlayhead(notes, t, limit);
  const earlier = messages[0] !== said[0] || recordings[0] !== notes[0];
  const later = messages.at(-1) !== said.at(-1) || recordings.at(-1) !== notes.at(-1);
  // A long burst of messages must never displace the latest replay at Now.
  if (latest && messages !== said) {
    const id = latest.ref?.id;
    const pinned = said.find(s => s.event.ref?.type === "huddle" && s.event.ref.id === id);
    if (pinned && !messages.includes(pinned)) messages.unshift(pinned);
  }
  let nearest: string | null = null;
  let d = Infinity;
  for (const s of messages.length ? messages : recordings) {
    const dd = Math.abs(s.at - t);
    if (s.at <= t + 60_000 && dd < d) {
      d = dd;
      nearest = s.id;
    }
  }
  return { said: messages, notes: recordings, nearest, earlier, later };
}

/** which cursor sample t falls on (-1: none within 2 s, as TakePlayer.cursorsAt reads them): the past redraws only when it changes */
export function sampleAt(c: Array<{ at: number }>, t: number): number {
  let lo = 0;
  let hi = c.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (c[mid].at <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && t - c[lo - 1].at <= 2000 ? lo - 1 : -1;
}

/** a short "3 changes" */
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

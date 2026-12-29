/**
 * The timeline (2026-11-25): what happened on a grid, and when. Every grid has one, and every section has
 * its part of it. Two things are kept, both by the server alone (apps/server/src/timeline.ts):
 *
 *  1. **History**: the board document's changes, each with its time, from the moment keeping began. The
 *     board as it was at any moment is rebuilt from them (the same base-and-timed-changes a Replay take
 *     is: `TakeFrames`, `TakePlayer` in replay.ts).
 *  2. **Events**: one line per thing that happened, in a lane: a card added or removed, a message, a
 *     person on the grid, an agent's run, a tool call or a command behind the scenes, a voice or video
 *     note. A primitive that is added later says what happened to it with a new kind; nothing else changes.
 *
 * A **place** is where something happened: a section's id, or `GRID_PLACE` ("*") for the grid itself (the
 * same word the council's `agents` map uses). A section that hosts a grid card *is* that grid: its
 * timeline is the child grid's own (`board` there), not a filter of this one.
 *
 * The architecture, the invariants and what is not built: docs/timeline.md.
 */

import type { TakeHead } from "./replay.ts";

/** the lanes a timeline is drawn in, top to bottom */
export const TIMELINE_LANES = ["people", "agents", "behind", "changes", "chat", "notes"] as const;
export type TimelineLane = (typeof TIMELINE_LANES)[number];

export const TIMELINE_LANE_NAMES: Record<TimelineLane, string> = {
  people: "People",
  agents: "Agents",
  behind: "Behind the scenes",
  changes: "Changes",
  chat: "Chat",
  notes: "Voice and video",
};

/**
 * What an event is. `lane` is where it is drawn; `span` kinds have an end (`end: null` while they go on).
 * A new primitive adds its kinds here and nowhere else: the server stores the kind as a word, and a
 * reader that doesn't know a kind draws it in Changes with its `text`.
 */
export const TIMELINE_KINDS = {
  // what the grid holds
  "card.add": { lane: "changes", span: false },
  "card.remove": { lane: "changes", span: false },
  "card.move": { lane: "changes", span: false }, // to another section
  "card.place": { lane: "changes", span: false }, // dragged or resized inside its section; one per card and actor for each stretch
  "card.rename": { lane: "changes", span: false },
  "card.edit": { lane: "changes", span: false }, // its words, cells or settings; one per card and person for each stretch of work
  "card.pile": { lane: "changes", span: false }, // a note put on others, a pile turned to another note, or gathered
  "card.unpile": { lane: "changes", span: false }, // a note taken off its pile, or the pile spread out
  "section.add": { lane: "changes", span: false },
  "section.remove": { lane: "changes", span: false },
  "section.rename": { lane: "changes", span: false },
  "section.move": { lane: "changes", span: false },
  "section.mode": { lane: "changes", span: false }, // Grid, Flow or Free
  "section.resize": { lane: "changes", span: false }, // it covers more or fewer cells; one per person for each stretch
  "section.archive": { lane: "changes", span: false }, // off the grid, every card kept
  "section.restore": { lane: "changes", span: false },
  "grid.track": { lane: "changes", span: false }, // a row or column added or removed with no section of its own
  "grid.resize": { lane: "changes", span: false }, // a row or column made larger or smaller, or the room between sections; one per person for each stretch
  "wire.add": { lane: "changes", span: false },
  "wire.remove": { lane: "changes", span: false },
  "build.commit": { lane: "changes", span: false }, // a commit in a This computer project's checkout, seen by the watch (localdev.ts)
  // what was said
  "chat.message": { lane: "chat", span: false }, // in a conversation on this place (a chat card), or sent with a link to it
  "chat.ask": { lane: "chat", span: false }, // a person's ask to an agent here
  "chat.answer": { lane: "chat", span: false }, // what the agent said back
  huddle: { lane: "chat", span: true },
  "huddle.join": { lane: "people", span: false }, // read from the huddle's own record, only for those who may see it
  "huddle.leave": { lane: "people", span: false },
  // who was here
  "person.here": { lane: "people", span: true },
  // agents, in the open
  "agent.run": { lane: "agents", span: true },
  "agent.seat": { lane: "agents", span: false }, // put on, or taken off, the place's council
  "agent.say": { lane: "agents", span: false }, // one line an agent chose to say aloud about its work (guestseats.ts)
  // agents, behind the scenes: work with no cursor on the grid
  "agent.tool": { lane: "behind", span: false },
  "agent.code": { lane: "behind", span: false }, // a script run in the isolate (run_code)
  terminal: { lane: "behind", span: true }, // a command in a machine or terminal of the place
  prompt: { lane: "behind", span: false }, // the place's standing instructions to its agents, set or changed
  // notes left to be played back
  "note.audio": { lane: "notes", span: false },
  "note.video": { lane: "notes", span: false },
} as const satisfies Record<string, { lane: TimelineLane; span: boolean }>;

export type TimelineKind = keyof typeof TIMELINE_KINDS;

export function timelineLane(kind: string): TimelineLane {
  return (TIMELINE_KINDS as Record<string, { lane: TimelineLane }>)[kind]?.lane ?? "changes";
}

export interface TimelineActor {
  kind: "person" | "agent" | "system";
  /** a person's user id; an agent's seat or crew id when it has one */
  id?: string;
  name: string;
  color?: string;
  /** an agent's: the person it worked for */
  for?: string;
}

/** what an event points at, for the reader to open or play */
export interface TimelineRef {
  type: "chat" | "run" | "file" | "huddle" | "machine";
  id: string;
  /** chat: the conversation; machine: the card */
  within?: string;
}

/** a voice or video note's own facts (also on the card: MediaDoc.note) */
export interface MediaNoteInfo {
  fileId: string;
  mime: string;
  /** how long it runs, ms */
  ms: number;
  /** audio: its loudness, 0..1, in about 48 steps, for the drawn wave */
  peaks?: number[];
}

/** ChatForm's title for this reader and the message position in the conversation identified by ref.within. */
export type TimelineChatMessageData = {
  body: string;
  channelName: string;
  seq: number;
  root?: string;
};

export interface TimelineEvent {
  id: string;
  board: string;
  /** the section it happened in (the innermost one); null: the grid itself */
  section: string | null;
  at: number;
  /** span kinds: when it ended; null while it goes on */
  end?: number | null;
  /** a TimelineKind, or a later one this reader doesn't know yet */
  kind: TimelineKind | (string & {});
  actor: TimelineActor;
  /** the card it is about, when there is one (it may be gone by now) */
  object?: string;
  /** one plain line everyone who can see the grid may read: "added a note", "ran 3 tools", "left a voice note" */
  text: string;
  ref?: TimelineRef;
  /**
   * More, by kind, only for readers who may have it:
   *  - chat.message: `TimelineChatMessageData`
   *  - chat.ask / chat.answer: `{ body }` (the words)
   *  - huddle: { name?, startedAt, endedAt, transcriptLines, people } across all visits to sections
   *  - huddle.join / huddle.leave: { name? } the huddle's name
   *  - section.mode: `{ name, mode, was }` · section.add: `{ name, track? }` ("row" or "column", when one was made for it)
   *  - card.pile: `{ card, name, how: "on" | "turn", count }` · card.unpile: `{ card, name, how: "off" | "spread", count }`
   *  - grid.track / grid.resize: `{ track: "row" | "column" | "room" }`
   *  - note.audio / note.video: `{ note: MediaNoteInfo }`
   *  - agent.tool: `{ tool, ok }` · agent.code: `{ lines }` · terminal: `{ command?, exit? }`
   *  - card.*: `{ card: "note" | "table" | "media" | "map" | <panel kind>, name }`
   */
  data?: Record<string, unknown>;
  /** set when part of it is held back from this reader, saying why ("Only its members read this conversation") */
  withheld?: string;
}

/** `GET /api/boards/:id/timeline?section=&from=&to=&limit=` */
export interface TimelineSlice {
  board: string;
  /** the section asked for, or null for the whole grid */
  section: string | null;
  from: number;
  to: number;
  /** when keeping began for this grid: nothing is known before it */
  start: number;
  /** the server's clock when it answered */
  now: number;
  /** oldest first */
  events: TimelineEvent[];
  /** changes to the grid in each of `density.length` equal steps from `from` to `to` (the bar's texture) */
  density: number[];
  /** the sections these events name, as they are called now (or were, when last seen) */
  sections: Array<{ id: string; name: string; gone?: boolean }>;
  /** set when there were more events than `limit`: the newest were kept */
  more?: boolean;
}

/**
 * `GET /api/boards/:id/history?from=&to=` answers with a take's wire (replay.ts: "FRT1"): the board as it
 * was at `from` as the base, then the changes up to `to`, thinned to at most a few hundred steps however
 * long the stretch, and the cursors kept for it. Its head says when keeping began.
 */
export interface HistoryHead extends TakeHead {
  /** when keeping began for this grid */
  start: number;
  /** how many kept changes each step stands for, when the stretch was thinned */
  thinned?: number;
}

/**
 * What an agent did to a card, as the grid draws it (2026-12-05, Josh: "I don't see them visualize that they worked on
 * something, even if it is visual that fades with time"). Derived on each read from the timeline's `agent.tool` events
 * (no store of its own, and no route or tool makes one), per reader: a run that read beyond the grid leaves no mark for
 * anyone but its asker, its earlier steps included. No words of the model's travel in a mark.
 */
export type TrailAct = "read" | "write" | "made";

export interface TrailMark {
  card: string;
  section: string | null;
  /** the agent's name (a council seat's, or the crew's) */
  agent: string;
  /** its colour: `--color-crew-<crew>` */
  crew: number;
  act: TrailAct;
  /** the newest such step, ms */
  at: number;
  /** the run it was part of (its crew id), for its path and its trace; absent for an agent with no run (MCP) */
  run?: string;
  /** the reader asked for that run: "See the run" */
  mine?: boolean;
  /** what the step was, in the timeline's own words ("changed a card"), for a write or a card it made */
  what?: string;
}

/** `GET /api/boards/:id/marks`: the newest per (card, agent, act) in the last TRAIL_MARK_MS, oldest first */
export interface TrailMarks {
  board: string;
  now: number;
  marks: TrailMark[];
}

/** how long a mark stays on the grid */
export const TRAIL_MARK_MS = 7 * 24 * 3600_000;

/** the longest a voice or video note may run, ms: these are short notes, not recordings */
export const MEDIA_NOTE_MAX_MS = { audio: 5 * 60_000, video: 2 * 60_000 } as const;

# The timeline

On the full Foundation server, [Grid meetings](grid-meetings.md) create a timeline interval for each section they visit. Each interval points to the original session and counts non-system lines without copying the transcript. Older calls use the current section. Channel sessions require channel membership. On servers advertising `timeline` and `gridHuddleHistory`, [shared Grids](#shared-grid-history) combine server edit history with [saved Huddles](#shared-grid-huddles).

> Josh, 2026-11-25: "a timeline feature to every grid that also maintains its history of adding and deleting things, and chats that were had during that time frame. So as you move through the past you also see the chat associated with that moment of time in the section, this should be connected to a larger timeline of the whole grid, but you can temporarily scrub the timeline of a section. You should also see the agents that are working on the grid, and people's interaction with the grid, you should see video notes that people leave, and audio notes. There may in fact be agent work that is done behind the scenes of a section, not all agent work must be represented by cursors … terminal level commands … harness prompt, or agent council which should be a top meta level header for every section and every grid. Remember a section is a grid or a view and link to a grid."

The shared types live in `packages/protocol/src/timeline.ts`. The full server uses `apps/server/src/timeline.ts`, the shared server uses `apps/chatserver/src/grid_history.rs` and both use `apps/client/src/timeline/` for playback.

## 1. What was there before

- **Only the present was kept.** A board's Yjs update log (`board_updates`) is squashed into one snapshot every 500 writes, and the document garbage-collects. Nothing could answer "what was here on Tuesday".
- **Activity** is 400 lines inside the board document, with no section on a line, written by about seventy call sites; any editor's socket can rewrite it. It is a feed, not a record.
- **Replay takes** (`replay.ts`) keep a grid's changes and cursors, but only while a huddle records, for at most 45 minutes. The take's shape (a base, then timed changes, then cursors; `TakePlayer` rebuilds the board at a moment) is exactly what a timeline needs, and is reused as it is.
- **Agent runs** had a board but no section and no timed events; the crew, a T3 thread's section and a terminal's screen were in memory only. **Chat** is not tied to a grid except by a chat card (a reference), a message's place link, or a huddle taken to a section.
- **Voice and video notes** never existed in Foundation. They were Flowform's `video_note`; Foundation only imports those as video cards.

## 2. The model

### Places, and the meta layer

A **place** is a section's id, or `*` for the grid itself (`GRID_PLACE`, the word the council's `agents` map already uses). Every place has the same **meta layer** above its cards:

| Part | What it is | State |
|---|---|---|
| Council | the agents assigned to the place (`agents` map, `Council.tsx`) | built before |
| Timeline | what happened here, and the place as it was | **this work** |
| Harness prompt | the place's standing instructions to its agents | a kind is reserved (`prompt`); not built |
| Terminal | a shell that belongs to the place, for people and agents | a kind is reserved (`terminal`, fed today by machine cards); not built |

A section that hosts a `grid` card **is** that grid: its timeline is the child grid's own, asked by that grid's id. A plain section's timeline is the grid's, filtered to that section and the sections inside it. So there is one timeline per board, and a section's is always a part of some grid's.

### Shared Grid history

When `/api/capabilities` reports `grids: "sync"` and `timeline: true`, press **H** to
replay edits from the shared server, even on a fresh device. A section clock filters the marks to that
section and its descendants. The server sets the start and current time. Scrubbing draws a read-only
copy. Choose **Back to now** to resume editing.

Postgres keeps `grid_history` per Grid and epoch, independently of the short sync log. An existing Grid
starts with its state just before the first recorded edit. Earlier changes already folded into the Grid
cannot be recovered. [An import](shared-grids.md#moving-a-grid-here-and-back) can supply a retained
document history. The server derives marks from those changes and labels them **Grid import**.

Both [read routes](#the-wire) require current access to an unarchived Grid. A viewer can read them.

- `timeline` returns up to 2,000 marks, newest retained and displayed oldest first. One revision can
  carry up to 64 marks. The shared server records Grid changes only. Chat, agent runs, cursors and
  meeting recordings have no event stream here.
- `history` rebuilds the document from a checkpoint and subsequent updates. The shared server sends
  at most 600 timed steps and a 4 MiB response. It refuses a read requiring over 100,000 updates or
  32 MiB of changes since the checkpoint. Try a shorter range. A base over 4 MiB cannot play here.

### Shared Grid Huddles

Joining an open section Huddle as an editor starts a **Device timeline**. Watching, private meetings and channel calls are excluded. The client checkpoints the **whole Grid** and its edits, portal movements and sizes, call events, your own notes and transcription, and agent replies. **Record my media locally** also saves your camera, microphone and screen share. Other participants’ streams and Huddle notes stay out of your recording.

IndexedDB keeps each take in this app or browser profile, scoped to the server, account, Grid and Grid version (`epoch`). Switching Grids ends capture. The 512 MiB budget or available storage can cut a take short. Clearing site data removes local history.

**Previous huddles** lists this Huddle’s sessions. Choose **Open on timeline** after leaving.
**Today → Saved Huddles** browses calls while the Grid stays live, including calls older than the
server's Grid history. Shared servers with saved reviews and no `timeline` capability also open this
view from **H**. Agent speech can be synthesized again from saved replies.

**Fit section** shows the surrounding work if the Huddle would otherwise look small in the timeline. **Focus Huddle** returns to the room without seeking. On wide timelines select a line next to the recording to jump to that moment. On narrow timelines choose **Transcript** first. **Recorded Grid** brings back the section. The compact view fits portals to the available space and may nudge them away from other faces. Export retains the original positions.

**Save to timeline** publishes [your lines and agent replies](chatform.md#3-the-place) to Grid members.
With `gridHuddleHistory`, the client reads `GET /api/grids/:id/huddle-history` before looking up local
takes. It combines the latest 30 published reviews with device takes, showing a linked call once with
its local recording. Calls overlapping the Grid's range appear beside edits. If reviews cannot load,
Grid replay still works. Neither sync nor Grid import uploads device recordings.

#### Inspect an exported take

In a device replay, choose **Export Grid history** → **Download .frt**. Treat the file as a copy of the **entire Grid**, including edits outside the recorded section, notes and clip metadata. It excludes recorded audio and video.

From the repository root, inspect a moment offline with `node scripts/replay-huddle.mjs path.frt 1500`. Use whole milliseconds from zero through the take’s duration, or omit the offset for the end. JSON shows cards directly in the original section, portal positions, events, lines and clip metadata through that moment. The command requires a completed section take. It never fetches media, runs recorded actions or changes a live Grid.

### Two records on the full Foundation server

**History** is the board document over time.

- `timeline_base (board_id, at, upto, blob)`: the document as it was when keeping began, a checkpoint every so often after (so the board at a moment is rebuilt from the nearest one, not from the beginning), and a fresh first one whenever old history is folded (below). `timeline_boards` keeps each grid's count of kept bytes and the state it last wrote, so changes made while the server was down are caught up when the grid next opens.
- `timeline_updates (board_id, seq, at, blob, by)`: every change after, merged into bursts (2 s) with `Y.mergeUpdates`, with who made it. Captured at the one place every board write passes (`onBoardUpdate` in `boards.ts`), whoever wrote: a person's socket, a tool, a server subsystem, a migration (left out, every later change that leans on it could not be applied). The board document is read as untrusted: a malformed card costs its own event, never the history or anyone else's events.
- `timeline_cursors (board_id, at, json)`: where people's pointers and agents' aims were, once a second while anyone moves (a take's `CursorSample`). Kept `FOUNDATION_TIMELINE_CURSOR_DAYS` (14).
- Compaction of `board_updates` is untouched: the present loads as fast as before. History is a second, append-only log.
- **A budget, said out loud.** `FOUNDATION_TIMELINE_MAX_MB` (256 per grid). Over it, the oldest changes are folded into a new base and `start` moves forward; the timeline then says "History begins …" at that point. Events are never folded.
- For a grid that existed before this, history begins the first time the new server opens it.

**Events** are one line per thing that happened: `timeline_events (id, board_id, section_id, at, end_at, kind, actor_kind, actor_id, actor_name, actor_for, object_id, text, ref_type, ref_id, ref_within, data_json, request_key)`. Append-only (a span's `end_at` is the one field set later). No route writes one: each is recorded by the server where the thing happens, and who did it is the session's or the transaction's to say, never the request's (a name a request claims, such as an MCP client's `as`, is a label, not the actor). Only a request's or a tool's own write is credited to its person or agent; what a subsystem writes later, on a timer, is the system's. Messages and huddles are not copied into this table: they are read from ChatForm's and the huddles' own tables for each reader, so an edit, a removal and who may read them stay theirs to say.

| Lane | Kinds | Recorded where |
|---|---|---|
| People | `person.here` (a span) | awareness: a person arrives on the grid, and leaves |
| Agents | `agent.run` (a span), `agent.seat` | a run starts and ends (`agent.ts`, T3 asks); the council changes (`posted.ts`) |
| Behind the scenes | `agent.tool`, `agent.code`, `terminal`, `prompt` | `runTool` (every door: HTTP, MCP, the agent loop, code mode); `run_code`; a machine's commands (`machineAsks`, `agentActs`) |
| Changes | `card.*`, `section.*`, `wire.*` | the document itself: what each burst added, removed, moved to another section, dragged or resized inside one (`card.place`), renamed or edited (words, cells, settings), per actor |
| Chat | `chat.ask`, `chat.answer`, `chat.message`, `huddle` | an ask to an agent and its answer; a ChatForm message in a conversation that has a card on the grid, or sent with a place link; a huddle on the grid |
| Voice and video | `note.audio`, `note.video` | a media card with `note` arrives in the document |
| Changes (builds) | `build.commit` | the This computer watch sees a commit in a project's checkout (`localdev.ts` `recordCommits`): on that project's section, at the commit's time, the system's, once per commit (`requestKey`) |

**One order, the same for every reader.** An event that comes from the document is stamped with the time of the burst that keeps its change, never earlier: the board rebuilt at an event's moment always holds that event's change (tested by replaying a person's session step by step). Events at one moment keep the order the server recorded them in (the row's place), so every read and every reader sees the same sequence. A stretch of typing in one card is one `card.edit` per person until they pause a minute (`FOUNDATION_TIMELINE_EDIT_QUIET_MS`); dragging and resizing one card is one `card.place` until they leave it 20 s; every keystroke and every step of a drag is still in the history, and plays.

**A new primitive** adds its kinds to `TIMELINE_KINDS` and calls `recordEvent` where its thing happens. Its cards' adds, removes and edits are already in Changes, because those come from the document, not from the primitive.

**What a person does to the grid itself** is told as they would say it (2026-12-28). `card.pile` and `card.unpile`: a note put on
another, a pile turned, a note taken off, a pile spread (`NoteDoc.under`). `section.mode`, `section.resize`, `section.archive` and
`section.restore`. `grid.track`: a row or column added or removed with no section of its own (a section made in a new one says
which in `data.track`). `grid.resize`: a row or column pulled, or the room between sections. **One act is one event**: the
server reads a whole transaction together (`actEvents`), so a pile that names ten notes again is one line, sections that only
made room say nothing, and a drag is one event for its stretch, as with `card.place`. A size a window works out for its cards
in the same act, and the server's own layout, are not anyone's act.

`huddle.join` and `huddle.leave` are never kept in `timeline_events`. Like the huddle's own span they are read, for each reader, from
the huddle's record (`huddle_events`), after the same check of who may see that session. Gone and back within a minute is a
dropped connection, and everyone leaving as it ends is its end. `huddle` carries `data.people`, the names already in its text.

Not recorded: a section's layout settings (direction, gap, columns), its host app being changed, a grid's name and theme, someone listening to a huddle
without joining it, an invitation sent to Slack or a calendar (one sent in ChatForm is that message, to its members), and
who was in a huddle that ran before this.

### Who may read what

1. The timeline and the history answer only to someone who can see the grid (a members-only grid is 404 to anyone else). A viewer may read both; nothing here is a write.
2. Reading never writes a board (the rule Replay has, tested the same way).
3. An event's `text` is a line anyone on the grid may read. Its `data` is filled per reader:
   - **A conversation's words** reach only its members, admins included. To anyone else the event is not there at all (a chat card already shows such a person a lock and nothing more).
   - **An agent's answer** is shown to the person it worked for. To others on the grid it is shown only if the run read nothing beyond the grid (the rule its reasoning already follows); otherwise `withheld` says so.
   - **A script's code and a command's text** follow what the grid already shows of them (a machine's ask is on its card); a script shows its length, not its text.
   - **An agent's step** (`agent.tool`, `agent.code`) of a run that read beyond the grid is, to anyone but the person it worked for, only "reading" or "changing the grid" in the section it stood in: no tool, no card, no step words (the work trail's rule).
4. History holds what a grid held, including cards since removed: that is what it is for. Removing a card does not remove it from the past. (An admin's purge of a stretch of history is not built.)
5. ChatForm on a chat server of its own (the desktop app's default) keeps its messages there. Foundation's server then has no `chat.message` events for it; the client asks that chat server, as the person looking. That server pages by message, not by time, so the client reads back a bounded way (200 messages) and past that offers the conversation itself.

### The wire

- `GET /api/boards/:id/timeline?section=&from=&to=&limit=` → `TimelineSlice`: the events, a `density` of changes for the bar's texture, the sections named, when keeping began.
- `GET /api/boards/:id/history?from=&to=&steps=` returns `FRT1` for `TakePlayer`, merged to at most `steps` changes (400 when left out, 4,000 at most). It holds the board at `from`,
  timed changes through `to` and, on the full server, cursor samples.
- On the full server, `read_timeline` gives an agent the same slice as words.
- **Live.** Whenever the server keeps a burst or records an event it nudges every window on that grid over the board's own socket (message type 2: the time, nothing else). A window with that grid's timeline open at now reads it again within 1.5 s, as the person it is, so who may read what stays the route's to say. A timeline that is looking back keeps what it has and reads again when it comes back to now. A grid this window isn't joined to (a section that is another grid) is read again every 20 s while open.

## 3. What a person sees

Choose **Timeline** at the beginning of the controls to see activity types and conversations in the current range. The Grid also has a button for each occupied lane. Press a button again or choose **All activity** to clear the filter. The filter changes the marks, the moment and stepping with `[` and `]`. The time and the board shown at that time stay the same.

For a readable local message, the server returns its channel name for this reader, message sequence and optional thread root alongside the body. The conversation key is the channel ID in the chat reference. A name alone cannot establish a link. Select a message to seek, or use its open button to go to the original message in the local ChatForm. A chat card on a separate server still asks that server for its conversation.

Portraits and small pictures share the track with icons for calls, messages and recordings. Marks close together share an icon. Hover for the name and time. Around the playhead the first page has up to 12 messages and 12 recordings, plus the latest completed meeting at Now if needed. **Show earlier activity** and **Show later activity** expand the list. When nobody spoke, the sidebar can show the nearby work instead.

- **A clock** in the grid's tab (beside ⓘ) and in every section's header. `H` opens the grid's.
- **The grid's timeline** is a band along the foot of the grid, on the floor (a hairline above it, the grid's paper under it): the transport (back to now, play, speed, the moment in words, the range: hour, day, week, all), then the lanes, with one playhead through all of them. Agents are violet, as everywhere. Behind-the-scenes work is drawn hollow, under the agents' own lane: it happened, and no cursor showed it.
- **Scrubbing** shows the grid as it was: every section draws its cards from history, for this person only, with a banner that says when, and *Back to now*. People's pointers are drawn where they were, and an agent's on the card it was aimed at (what it was doing then is in its lane, not on its pointer). Nothing can be edited in the past.
- **The moment**: beside the playhead, what was said around that time (asks, answers, messages, huddles) and the voice and video notes left then, which play there. A chat card in the past is drawn as its mark and name; what was said in it is in the moment.
- **Expanded** (2026-12-28): the button beside Close opens the band taller, and it stays so for that person (`timeline.size`). Under
  the lanes is the story (`StoryStrip.tsx`, `story.ts`): what happened, in order, each stop with an icon for its kind, a small preview
  and who did it. A run of the same thing by the same hand within ten minutes is one stop. The stop at the playhead is
  filled and comes into view; a press goes there, and the left and right arrows walk it. A preview only reads what this reader
  already has: their slice, the cards on their grid now and, for a card that has gone, their own copy of its history
  (`lastLooks`, on a document of its own). What is withheld says why, and a card that doesn't read shows its kind's drawing.
- **A section's timeline** opens from its clock: a slim bar that unfolds from under the section's header (where the clock is), over the top of its body, its own range and playhead. Scrubbing it takes only that section into the past; the grid's timeline, if open, shows where the section's playhead is, and *Follow the grid* joins them again. Closing it returns the section to now. A section that is a grid opens that grid's timeline.

### Watching a build

**Watch the build**, in the grid's timeline, plays the whole grid being made, from its first change, over 1, 3 or 5
minutes. `?board=<id>&watch=build&minutes=<0.25 to 15>` opens straight into it, for an audience or a film
(`docs/grids/README.md`). It is for the full server's own grids: not a shared Grid, and not Foundation Beta. The ordinary
Play, meetings and a section's own timeline are as they were.

It is two reads (every page of events this reader may have, and the finest history), and it writes nothing. The code is
`apps/client/src/timeline`: `logic.ts` (the pace) and `build.ts` (everything decided) are pure and tested in
`test/build-watch.test.ts`; `watch.ts` holds the one build being watched; `BuildSection`, `BuildMarks` and `BuildWatch`
draw it.

- **The pace** (`buildPace`) maps playing time to board time, forwards only. Every change has its moment, a quiet hour is a
  beat, and the length is the one chosen; a short build ends early rather than drag. Seeking, the lanes and the clock stay
  in board time. It keeps to the clock: a slow machine draws fewer frames and shows several changes at once.
- **The closing line** says how long it was worked on (`workedFor`): pauses over half an hour are left out, so a change
  the next day, or the server opening the grid again, does not stretch it.
- **What is drawn.** A card that is already as it is now is the live card, shown by an attribute (`data-build`). One that
  isn't yet, or is gone, is drawn from the history (`OldCard`). Cards stand where they stand now, so nothing jumps about as
  a section fills: how a card was moved around is not shown. A table drawn from the history has the live table's columns
  and rows, and shows what its formulas came to in that document (`panels/pastTable.ts`).
- **The camera** (`planShots`, `cameraPath`) opens on the whole grid until the first change has landed, frames the busiest
  section, takes in others at work while the words can still be read (`LEGIBLE`), stands at least 3.6 s, travels at a
  steady speed, and is back on the whole grid before the end. Who is at work elsewhere is named over the strip. A
  person's own pan or zoom takes the view at once, and **Follow the work** gives it back. With less motion asked for, it
  stays on the whole grid.
- **The strip** says who, what and where, a line an agent said (`agent.say`), and how much is on the grid. Who did a
  thing is the server's word. A name an outside agent gives itself (`data.as`, `claimed`) is shown as its label, with whose
  agent it is: "Ada, an agent working for …". A withheld event is never a step, a caption or counted in the words. With
  several agents talking, one line at a time is up long enough to read; all of them are in the lanes.
- It starts once the grid's pictures are in, or after 10 s. Space pauses, the arrows move 5 s, F follows, Esc goes back.

An agent's tool calls are each kept as a change of their own, however quickly they follow each other, so a build
doesn't arrive in lumps.

## 4. Voice and video notes

A note left to be played back is a `media` card with `note` set (`MediaDoc.note`: who, when, how long, the file, a voice note's wave) and `media: "audio" | "video"`. The clip is an ordinary upload: archived, never deleted, served as passive media. Recording starts only on a person's press of Record (the microphone or camera is not opened before it), runs at most 5 minutes of voice or 2 of video, and can be thrown away before it is left. Nothing is sent outside Foundation; there is no transcript yet (the local transcriber is on the plan). On the full server a note has its own timeline lane and plays there even after its card is gone. A shared Grid keeps the card change and a reference to its Grid file.

## 5. Built, and not

See SPEC §0.21 for what was checked. Not built, each reserved in the model rather than implied:

- A place's **harness prompt** and its **own terminal** (the `prompt` and `terminal` kinds exist; a machine card's commands feed `terminal` today).
- **Restoring** from the past (bring a removed card back, or a whole section): the timeline only looks.
- A **purge** of a stretch of history, and a per-person opt-out of kept pointers.
- **Transcripts** of voice and video notes, and leaving a note *for* a named person.

## The grid's marks (2026-12-05)

`GET /api/boards/:id/marks` answers anyone who can see the grid (a viewer may read; anyone else gets 404) with what agents did to its cards in the last week: for each card, agent and act (read, write, made), the newest step. Nothing stores a mark: they are worked out from the `agent.tool` events at every read, so no route or tool creates one. Each step keeps, in the server's own keys, what it did (from the tool's own `write` flag), who it worked for and its crew colour; a run's span keeps who asked and whether the run read beyond the grid. Marks are projected for the reader each time: once a run has read beyond the grid, its marks, the earlier ones included, are its asker's alone, in open windows (the timeline's push tells them) and after a restart. A read reaches the timeline at once and later reads in the same stretch count into it (it used to be written after 30 s). The client draws them in `apps/client/src/shell/TrailMarks.tsx`; SPEC §0.47.

## Who put a card there (2026-12-09)

The board document has a server-kept map, `placed` (`packages/protocol/src/placed.ts`, `apps/server/src/placed.ts`): card id to `{ by, name, at }`. A card that first appears in a transaction from a person's sync socket is stamped with that socket's person, the same rule as the timeline's actor; a move, an edit or a carry to another section never rewrites it, and removing the card removes the entry. A card an agent's tool or the server made is not stamped (its `createdBy` says who). The map is one of `SERVER_MAPS`: a socket that writes it has its change put back. It is bookkeeping (origin `placed`), like `workers`, not an event of its own, and it rides the board document to anyone who can read the grid.

A person's note left on a card (`NoteDoc.about`, the card's menu → *Leave a note on this…*) is an ordinary card write over the socket, so who left it is stamped the same way and shown on the note's tab.

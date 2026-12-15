# Review films from Creation

A review card is a review film made by Creation, shared to a grid. The creative team marks each of its timed notes
*To fix* or *Resolved*, and Creation reads the statuses back. Creation makes and keeps the films. Foundation shows the
film and keeps the notes and their statuses. Foundation makes no outgoing call: Creation pushes and pulls.

Built 2026-12-06. The shape is `packages/protocol/src/reviews.ts`, the server `apps/server/src/reviews.ts`, the card
`apps/client/src/panels/ReviewView.tsx`, and the tests `apps/server/test/reviews.test.ts`.

## The shape

- **The card** is a `review` panel. Its `review` field holds Creation's review id, title, round, length in seconds,
  fps, the film and its shots (`{index, start, end, app, label}`), plus optional sections. The film is either
  `filmFileId`, an upload archived on this grid, or `filmSrc`, an http(s) address. The card plays `filmFileId` when
  it has one.
- **The notes** are not on the card. They live in the board's `reviews` map, card id → event list. The server is the
  only writer (`boards.ts` `SERVER_MAPS`), so a person's socket can't forge a note or a status.
- **An event** has Creation's `NoteEvent` shape:
  - note: `{kind:"note", id, note, at, shot, text, by:{name,id}, on, via}`
  - status: `{kind:"status", id, note, status:"open"|"to_fix"|"resolved", by, on, via}`

  Events merge by `id` as a union and are never edited or removed. A note as it stands is its note event plus the
  latest status event by `on` (`foldReviewNotes`, the same rule as Creation's `foldNotes`).
- **The `reviews` table** (`db.ts`) has one row per board and review id, pointing at the card. A second push for the
  same review finds the first card. If that card was removed from the grid, the push makes a new one.

## The tools

All four go through `runTool`, so request_id replay, the viewer refusal and the audit row apply to each. They are
reachable over REST (`POST /api/boards/:id/tools/:name`, body = the input) and over `/mcp`.

| Tool | Input | Does |
|---|---|---|
| `push_review` (write) | `{review, events?, section?, request_id?}` | Makes the card, or updates the one this review id already has, and merges the events. Each event must say `via: "creation"` and keeps its own `by`: these events are Creation's record. If any event says `via: "foundation"`, the whole push is refused (403) and nothing lands. A `filmFileId` must be a file on this grid. Answers `{card, review, events, notes, counts, created, added}`. |
| `read_review` (read) | `{card}` or `{review_id}` | Answers `{card, review, events, notes, counts}`. A viewer may read. |
| `set_review_note` (write) | `{card, note, status, request_id?}` | Adds a status event: `by` is whoever is signed in, `via: "foundation"`, `on` is now. An unknown note is a 404. A viewer is refused. |
| `add_review_note` (write) | `{card, at, text, request_id?}` | Adds a note event at `at` seconds (rounded to 0.1 and held to the film's length). The shot comes from the card's shots, and `by` is whoever is signed in. |

**Who** is always the session, never the request (`audit.ts` `actorScope`). A person in their browser is
`{name, id}`. An agent's bearer (`POST /api/agent/token`) or MCP is `{name: "<person>'s agent", id: null}`, so an
agent's press is never recorded as the person. A `by` or `via` in a request body is ignored.

## The film

Creation uploads the film once with the ordinary upload route:

```
POST /api/files?board=<board id>&name=<file name>
authorization: Bearer <token>
content-type: video/mp4
<the raw bytes as the body; not multipart>
```

The answer is `{file: {id, name, mime, size, sha256, url: "/files/<id>", ...}}`. Put `file.id` in
`review.filmFileId`. Uploads are content-addressed: the same bytes on the same grid return the same row. The limit is
`FOUNDATION_UPLOAD_MAX_GB`, 16 GB by default. A body over 64 MB streams to disk. The card plays the file from
`/files/<id>`, which supports byte ranges.

## The card

The film plays in a 16:9 well. Under it is a strip: the film's shots, a tick for each note in its status tone, and
the playhead. Then the counts of open, to fix and resolved. The notes are listed in film order. Each shows a timecode
(`m:ss.s`); pressing it seeks the film there. Then the shot label, the words, who left the note (marked "here" when
it was left on Foundation), and the three-way status control with who set the status and when. At the foot, *Add a
note at the current time*. A viewer sees the status as a word and no controls. The specimen is on `#/design`,
under *Review films*.

## Back to Creation

Creation pulls. Its *Sync with Foundation* action, and a light poll while a review is open, call `read_review` and
merge the events into its own list by id. Status changes Creation makes are pushed back with `push_review` as
`via: "creation"` events. Foundation's egress rules are unchanged, because it never calls out.

## Not built

- No live push to Creation. Creation polls.
- A card removed from the grid leaves its `reviews` map entry and its table row. The next push makes a new card.
- The card has no frame-accurate stepping. Notes seek the video by seconds.
- An agent token is not limited to one grid: it acts as its person on every grid that person can see.

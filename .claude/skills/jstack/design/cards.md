# Cards

A card is two things: a **carrier** and a **face**.

```
 +--------------------------------------+    carrier: light grey, the thing you grab
 |  [K] Title                    (mark) |    head: kind, name, where it is in a run
 |      meta line · meta                |    meta: what, where, when
 | +----------------------------------+ |    face: straight under the head
(o |  Prompt  [ a field it fills    ] | |    a bay sits on the edge beside the row it
 | |  744 QTY      520 QTY            | |    feeds or comes from (flow.md, "Bays")
 | |  ~~~~ visualization ~~~~         |(o)   and takes no height of its own
 | +----------------------------------+ |
 |  status line               [ Run ]   |    foot: what happened, the one action
 +--------------------------------------+
```

## The carrier

- A light grey step off the ground (ink mixed into paper, about 6 %), with no border. Its corner
  is the face's corner plus the inset, so the two curves are concentric.
- It holds everything *about* the card: kind tile, title, a meta line, the state mark, the bays
  on its edges, the status and the one action. This is the meta level; it is what you grab, and the whole
  carrier outside its buttons is the drag handle.
- The head: a kind tile, the title in semibold, and under it a meta line in small muted type that
  says where and when ("this computer · 12:45", "Apr – Sep 2025"). Two lines, not one tall bar.
- The inset between carrier and face is one value on all four sides.
- Where a surface keeps chrome hidden at rest (Foundation's cards), the carrier is that chrome: it
  slides out from behind the face on hover and the face does not move.
- The face's own stroke is the faintest line that still reads on the ground (about 10 % of ink).
  The carrier does the framing; the stroke only keeps a white face off white paper.
- A resize is said by the carrier, not by a mark of its own: the part of the rim that would move
  (a corner, or a whole side) takes a darker step of the carrier's tone under the pointer. Nothing
  at rest, and no gleam, dot or handle drawn on the face.
- Every container is a carrier and a face: a table (its bar is the carrier), a section (its head,
  and a rim round it), a composer (its formatting row). One carrier is forward at a time, the
  innermost under the pointer; the ones outside it step back.
- With the interface hidden (presenting), the carrier stays the same form in a fainter tone, about
  half way back to the face.

## Chrome in use: the note's interaction for every primitive

The owner, 2026-12-09: "the slack primitive and all primitives should follow this UI pattern to add
features and formatting to them."

- **One pattern for every primitive.** At rest a card is its content. In use, its bar slides out
  above (what you do to the card) and its tray slides out below (what you do with what it holds: a
  note's formatting, a chat's composer options, a file's actions, a picture's fit and crop). Both are
  the carrier; the face does not move.
- **A primitive's own features go in its tray.** Not in a row inside the face, not in a panel of
  their own, not in a second bar. A new primitive with features starts by listing what goes above
  and what goes below.
- **A container is the exception.** A surface whose name a person reads and edits while working
  inside it (a section) keeps its head out at rest (`sections.md`).
- **Every primitive's chrome is the same size and the same parts.** The owner, 2026-12-09, of a
  picture's first tray: "too large, keep it in the same tightness as notes, and some of that
  functionality should be at the top of the image, the icons are the wrong color as well, try to keep
  the UI unified." A new primitive does not get a chrome of its own: it takes the bar every card
  wears and one line of tools below at the height of the reference card's (the note's), drawn with
  that card's buttons, in its icon colour, with its separators. What chooses or names the thing
  (which one of several, its name, its view) goes on the bar; what changes its content goes on the
  line. Words under an icon, a second row or a taller tray need a reason the reference card would
  share.

## Who put it here

The owner, 2026-12-09: "many of the primitive objects should assign the person that uploads them as
the people who put them there including notes images and etc."

- **Every card knows who put it there.** The server records it from the session, never from what the
  request says. It is shown quietly: a line in the card's menu ("Put here by Name"), never a badge on
  the face at rest.
- **A note can be left on a single card.** The owner: "putting a note down on an individual object
  that gets attached to that object and indicates me as the user who put that note there." The note
  belongs to that card: it sits on the card's edge, moves and goes with it, and says who left it.
  It is not a card of its own beside it.

## Stacks

The owner, 2026-12-09: "With images I would like to create a stack / gallery by dragging them on top
of each other, but also have the ability to have them overlap a little bit, and control their crop
and their fit inside the image frame."

- **Dropping a thing on a thing of its kind stacks it.** A picture dropped on a picture makes one card
  that holds both: there is one selection ring, and the bar walks the stack.
- **A stack is a pile, not pages.** The owner, 2026-12-09: "more physical as opposed to page, they
  should physically stack on top of each other like a card stack, slightly varying the rotation and
  being able to be moved as a group with a handle, but also being able to remove one image at a
  time." What is under the top one is drawn as itself (not as blank edges), each at a small tilt of
  its own that it keeps, a few px off its neighbour; it squares up while the stack is in use. The
  card's handle moves the whole pile; a drag on the top thing lifts that one off and puts it down
  where it is let go. A counter and arrows alone make a stack read as a pager.
- **Beside is not on.** Dropped next to it, it stays its own card; it overlaps only where the
  container lets cards overlap or the card is unlocked (`sections.md`).
- **Fit and crop are the frame's, not the file's.** Fill or fit whole, and the crop, are set from the
  tray and kept on the card; the uploaded file is never changed.

## The face

- White (the paper token), a hairline or the tone step alone, the card-face corner.
- It holds only the work: figures, a visualization, rows, a preview. No title bar inside it, no
  second card inside it.
- **A grid, not a stack.** Contents sit on a column grid (two or four columns on a 4 px baseline).
  Figures go side by side; a visualization spans the full width; rows align their values on one
  right edge.
- **Figure tiles:** label above in small muted type; the figure large, semibold, tabular; its unit
  after it, small and muted; a change chip beside it only when the change has a meaning (good or
  bad, in the state colours, with its sign).
- **The visualization is the signal.** Drawn from the data the card holds: a curve, a waveform, a
  frustum, a floor. Recessive grid, round ticks, labels at line ends, one hue on the series in
  question and greys for the rest. A forecast or anything not yet real is dashed or hatched, never
  just paler.
- **Rows:** name left in muted, value right in ink, tabular; at most four before the card opens
  into its editor.
- Empty: the face keeps its frame and says what to wire or do, in one line.

## State and selection, with no outline

| State | Carrier | Head |
|---|---|---|
| At rest | carrier tone | nothing |
| Pointed at | one step darker | action buttons appear |
| Selected | one step darker again, a 1 px ring in ink at about 55 %, lifted one shadow step | nothing |
| Queued / running | carrier tone | a spinner or progress ring in the head; the status line counts |
| Waiting for the owner | a pale tint of the waiting colour | the waiting mark and word |
| Failed | a pale tint of the danger colour | the danger mark; the status line says why |
| Done | carrier tone | a small check, then it fades to nothing on the next edit |

Never a border thicker than 1.5 px, never the accent or pure ink as a frame, never a stripe.
Focus from the keyboard is the system's focus ring, drawn once round the carrier.

## Sizes

Named by role; the project's values are in `project.md`.

- Carrier inset: 4. Head padding: 8 top, 12 sides. Face padding: 12. Gaps: 12 between groups, 8
  between a label and its control, 4 between a label and its figure.
- Title: the 13 px role, semibold. Meta and labels: the 11 px role. Rows and controls: 12.
  Figures: 18 to 22, semibold, tabular.
- Kind tile: 20 px with a 12 to 14 px icon. Head buttons: 24 px. The one action: the button height.
- Widths come from a short scale (for example 240, 300, 360, 480), not from each card's content.

## Check

- Squint: the card is two masses (grey frame, white face) and one dark thing (the figure or the
  picture).
- The grab test: can you tell where to hold it without reading?
- Cover the title: can you still tell what kind of thing it is from its face?

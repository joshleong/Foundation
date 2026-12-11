# Flow: bays, lanes, tags and carriers

Read this before drawing or changing a node flow: ports on a card's edges, the wires between
cards, the words on a wire, and what travels along it while work runs. The canvas they sit on is
`canvas.md`; the same flow as an isometric floor is `floor.md`.

A flow is a factory floor seen from above. Cards are stations. Ports are bays. Wires are lanes.
What runs along them is the work.

## Bays (ports)

A port is part of the card, "an extension of the card", not a dot placed on it. The owner, on a
card whose ports sat in a band above its face: "I don't think that the inputs and outputs should
push down the card, there should be a relationship with the contents of the cards and the inputs
and outputs."

- A bay is a tab of the carrier that reaches out past the card's edge: a half-round on the left
  for an input, on the right for an output, in the carrier's tone, drawn behind the face so the
  card and its bays read as one cut shape. The kind's colour is a small mark inside the tab.
- **Bays never take a row or push the face down.** The card is head, face, foot; the bays sit on
  its edges, over the rim, and take no height. The face starts right under the head.
- **A bay sits beside what it feeds or comes from.** An input is centred on the row of the face
  it fills or overrides (the prompt field, the count, the reference picture); an output on what
  shows it (the result, the list, the figure). The bay and the row share one centre line. When a
  wire overrides a field, the field stays and says so quietly ("from the wire"), so its bay still
  has its row. Several bays for one row spread round it.
- A bay that relates to no row stacks down its edge from the top of the face, on one rhythm.
  Two bays on an edge never overlap; a collision moves the lower one down, keeping their order.
  Only when a card has more bays on a side than its face is tall may the face grow to hold them.
  A folded card stacks its bays beside its head.
- **At rest a bay is its tab and its mark,** nothing more: no name in the card. Its name, and
  after it what it takes or holds ("image · optional", "3 texts"), slide out from the tab as a
  small label tab outside the card's edge when the card is pointed at, focused or selected, or
  while a wire it would take is carried. A short slide and clip, no bounce, a moment's linger on
  leave, nothing under reduced motion. The label is never a target, so dragging from the bay
  still works; the full description stays in its tooltip and for screen readers.
- A bay's place comes from layout, never from the card's tilt, lift or hover, and the lane is
  measured again whenever it moves.
- **Empty or holding:** an empty bay's mark is hollow; a bay that holds a value is filled. An
  optional input that is not wired is fainter and has no tab until a wire comes near.
- **What kind of output, by form:**
  - one value: a single tab;
  - many values (an array, a batch): a stack, two more edges showing behind the tab, and a count;
  - on a timetable or a stream: the tab's mark is a ring that ticks when it fires;
  - held for the owner: the tab is closed (a flat edge) until accepted.
- Shape also says type where the project has type shapes; colour is never the only signal.
- The target is at least 24 px on screen, at every zoom the canvas shows bays, even when the mark
  is 8 (`canvas.md`, What keeps its size). Pointed at, a bay opens a little (the tab
  grows 2 px); while a wire is carried, bays that can take it open and the rest close flat.

## What a station could give

What a node could put out but does not yet (a list it could pull, a file, an address) is drawn as a **ghosted
node** on its output side, never as a strip on the node itself. The owner, 2026-12-10: "put the potential outputs
as ghosted templates on the right side … use the node visual language that we developed in the flow system of
creation … clean and treat it with strong physicality."

- It is a real node, half made: the carrier faint, a bay where its lane would come in, a head on the carrier, and a
  face that is only a dashed edge with what would be in it shown see-through.
- Under the pointer it takes form (carrier whole, face paper, a small lift); pressed it sinks and is made.
- Its lane is the could-be kind and carries no words: the node names itself.
- No colour of its own: the kind is said in words. A glimpse of what would come out only while there are few;
  past that, head, one line and its press, so the side still fits.

## Lanes (wires)

The project's routing rules stand (its routing module, which `project.md` names: horizontal,
vertical and 45° only; a straight
lead out of and into every bay; long rounded turns; never through a card; parallel lanes where
wires share a bay; the under wire is cut at a crossing). This chapter adds how a lane is drawn.

- 1.5 to 2 px on screen at every zoom (the line-weight steps, `language.md`), in its kind's colour
  at rest strength; full strength when it holds something.
- It leaves and enters a bay **on the bay's axis**, so the tab and the first run of the wire are
  one continuous form.
- An arrowhead only where direction is not obvious from the bays (a lane going back, a tee).
- A lane that splits does so at a rounded tee, after the lead, never at the bay.
- Waypoints: a small dot where a lane changes run, shown when the lane is selected, so its path
  can be read and later moved.
- **A lane runs on a road bed.** Under every line, a soft bed about 10 px wide following the same
  route, a light step off the table, quieter than a card's carrier. It is drawn in one layer under
  every line and card, so where lanes share a run their beds merge into one wider road instead of
  stacking outlines, and where the under line is cut at a crossing the bed goes on: the road
  crosses, the line tunnels. The bed ends under the bay's tab, so tab, bed and line are one form.
  The owner: "the light grey routes below the data lines are important ... highway, road like city
  like routes between the cards". Check a board of 20 or more lanes: the beds must not go muddy.
- Wires and their beds sit on their own layer, under containers and cards at rest (`language.md`,
  rule 2); a picked lane may come up to show its whole path.

## Tags (conditions and filters on a lane)

People understand a flow from the words on its lanes.

- A tag is a small pill sitting **on** the lane (the line is masked behind it): the face's paper,
  a hairline, the label role, 20 px tall. It sits at the middle of the lane's longest straight
  run, never on a bend, never over a card.
- It says the rule that governs what passes: a branch ("is true", "is false"), a filter ("first
  4", "images only"), a schedule ("every hour"), a count after a run ("3 images"), or a review
  ("needs the owner").
- Words are lower case, two or three at most, written from the data, never typed twice: the tag
  is derived from the node that owns the rule, and editing the tag edits that rule.
- A lane with nothing to say has no tag. Tags never label the obvious kind; colour does that.

## Carriers (work in motion)

When a station runs, its inputs arrive as small carriers travelling the lanes into its bays:
"robots moving through the factory and going into specific bays".

- A carrier is a small rounded square in ink with the kind's glyph or colour mark, about 12 px.
  It moves at a constant speed along the lane, slows into the bay and docks; the bay fills.
- Several values are several carriers, spaced; if the station is busy they queue on the lead.
- A lane that is not running has no carriers. Nothing on the floor moves at rest.
- While a lane flows, a quiet dash moves along its bed the way the work goes, besides the
  carriers; it stops when the lane stops.
- With reduced motion, there is no travel and no moving dash: the bay fills and the lane brightens.
  A dash that is the only sign a lane is running becomes a still, brighter bed, never a loop left
  cycling (`language.md`, rule 8).

## Rules between sections and cards

The same rules hold one level up, where a section or a grid pipes data to another: the section
has a carrier and bays of its own, lanes route round sections as they do round cards, and a tag
on a lane between sections names the rule. A lane never changes meaning between levels.

## Check

- Trace one lane with a finger from bay to bay without lifting it and without crossing a card.
- Cover the colours: can you still tell which bays hold something and which lane is conditional?
- Read only the tags: do they tell the story of the flow?
- Point at each bay at rest: can you say which row of the face it belongs to without its name?

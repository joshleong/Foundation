# Critique: the passes

Use this on pictures of the real surface, never on the code: in `playbooks/design.md` steps 4 and
10, in a full review (`review/critique.md` runs these passes inside its Assessment A), and after any
change a person will see. Make each pass alone, one at a time, on the captures from every width,
zoom and theme the project names. A pass that needs the surface in use (held, picked, opened) is
made on the running product and captured as it goes.

Passes 1 to 14 judge the picture at rest. Passes 15 to 20 put the surface in use. Passes 21 to 27
catch the classes of fault an owner most often corrects by hand (`language.md`, the classes of
correction), and several of them start with a measurement. Passes 28 to 37 are the finer reads.
Every pass names what to look for and the chapter whose rule it holds.

## The picture at rest

1. **One second.** Glance, look away. What did you see? It should be the object (the chart, the
   model, the route), not the chrome. If the answer is "a panel", nothing leads.
2. **Squint.** The surface should fall into a few masses with clear steps: ground, carriers,
   faces, one dark element each. Many similar masses means everything is medium. By day, a card
   reads as an object on the page, not as a grey wash: its fill differs from the page by a visible
   step.
3. **Outlines.** Count the borders thicker than 1 px and the things framed in ink or accent. Each
   needs a reason; state and selection are not reasons. A chosen row with a coloured side line is a
   finding: chosen is a full fill, picked is the one ring (`language.md`, rule 3).
   Then, with something held (a line dragged, a card carried): is the guide a hairline, whole
   from end to end, lighter where it crosses a surface, and the only thing lit (`guides.md`)?
4. **Edges.** Follow the left edge of text down a card, then across cards. Two or three x
   positions, reused on purpose. The same for the right edge of figures. Then check each
   container's insets: equal, on the 4 px grid.
5. **Type.** Cover the labels: are the figures still readable as the content? Cover the figures:
   are the labels clearly secondary? Count sizes and weights on one card (three and two), and on
   the whole surface (six sizes at most, all from the scale). Words a person reads are 11 px and
   up; only a unit or a stage tag's values go smaller, never under 9 px. No orphan word on a
   heading's last line.
6. **Icons.** Same family, same stroke, sized to their text, optically centred in their boxes,
   each matched by a word somewhere.
7. **Colour.** Name what each hue means. A hue with no meaning goes. One accent, on the one
   primary action and the chosen thing; a hue for data only with a legend. Then view in greyscale:
   is every state and kind still told apart? Switch to a theme the surface should follow (another
   day theme, night): a part that keeps its colour is painted outside the tokens.
8. **Trace a lane.** Bay to bay without crossing a card; tags readable; the flow's story told by
   its tags alone (`flow.md`).
9. **The grab test.** Where would you hold each thing? Where would you drop it? If you have to
   read to know, the form is not doing its job.
10. **At rest.** Is anything moving that has no work to show? Stop it. Turn on reduced motion and
    look again: a loop still cycling, or jumping a phase each frame, is a finding (`language.md`,
    rule 8).
11. **Zoomed out.** At half size: do cards still read as kind, title and state? Do bays still
    line up?
12. **Every theme, side by side.** The same passes in night and every other theme the project has,
    from pictures taken side by side, not from memory of the last one. Tone steps must survive
    (page, sheet, well, card, carrier each a visible step from the next); shadows usually do not.
    White on white, a ring the colour of the ink, neon at night and a day shadow on a night surface
    are findings (`language.md`, rule 9).
13. **Ours, and real.** Every control is one of the product's own (no raw range input, native
    select or `title` tooltip). No label above a heading that says what the heading says, and no
    heading over two lines. Every chart, number and name has data behind it; unknown says unknown.
    Nothing moves unless a person moved it or something arrived. Point at every picture, mark and
    shape that is not the person's work, a live preview or a control, and ask the owner's question:
    "what is this?" (`panels.md`, Colour and pictures).
14. **Cover the name.** Could this be any product's screen? Then the object is missing; add more
    of the thing, not more style.

## In use

15. **At rest, then in use.** Take the pointer away, then bring it back. Findings to catch
    (`cards.md`, `sections.md`):
    - a stack that reads as a pager (identical blank edges, a counter and arrows, no way to lift
      one off by hand);
    - a kind of card whose chrome is taller, roomier or another colour than the reference card's:
      put two side by side with their chrome out and compare bar and tray heights, button sizes,
      icon colour and separators (`language.md`, rule 4);
    - chrome that fades in instead of sliding from its edge, or that drops while the pointer
      crosses the gap between the card and its chrome;
    - chrome on call that answers the wrong hover: every container's tools showing when any one is
      pointed at, or a card's tools showing when the pointer is on its neighbour;
    - a primitive whose features sit in a row inside its face, or in a bar of their own, instead of
      sliding out below as its tray;
    - tools of different kinds in one undivided bar (what you add beside who works here beside what
      runs here);
    - a box, pill or shadow round tools that are about the surface they sit on.
16. **Hold it.** Pick a thing up and carry it slowly across its surface. Finding to catch: a guide
    shown where it cannot act, or before the hand is there (every drop place drawn on pickup, both
    sides lit when one is near) (`guides.md` 10).
17. **Open every menu and every list.** Findings to catch (`panels.md`):
    - a menu taller than one page, or one that scrolls inside itself; descriptions in a menu row
      longer than a few words;
    - a menu over a thing's bar that lists what can be added, or a menu over the paper that lists
      the thing's own settings;
    - two lists of the same things side by side;
    - a list in the side menu that shows only some of what the person belongs to, with no word on
      where the rest are;
    - an action missing with no word on why, where a person would look for it (merge on a pick that
      is not a rectangle);
    - a card with no way to tell who put it there, or a note about one card left as a card beside it;
    - a menu drawn by a component of its own instead of the shared one (`language.md`, rule 4).
18. **Leave every overlay.** Open each thing that covers the surface, then leave it by Esc and by
    pointer. Findings to catch (`panels.md`, Anything that takes over the screen): no words on how
    to leave, or a lone ✕ far from the eye; Esc that does nothing, or closes the overlay under the
    one on top; the camera, the selection or the keyboard somewhere else afterwards; an overlay that
    opened on a plain select.
19. **Pick every kind of thing, close up.** On anything made of cells or rows, pick one, a block, a
    whole row, a whole column and all of it, at the first and last row and column, and look at each
    at 2× (`tables.md`). Then pick one of every other kind of thing on the surface (a card, a
    section, a tab). Findings to catch: a ring a pixel off its lines; a rounded ring on square
    cells; a pick that lights something other than itself (every column letter for one row); a
    second outline or a darker block inside the pick; a ring thinner or doubled at the surface's
    edge; a ring of another weight or colour on another kind of thing; a ring and a focus ring on
    one thing at once; "the one you are on" (an open tab) drawn as a plate, a tint or a ring instead of opening into the surface it belongs to.
20. **Do the whole job on it.** Use the surface for the work a person brings to it, from start to
    finish, with the pointer and with the keyboard, and leave it the way a person would. Walk its
    kind's job list (`language.md`, Job lists; a table: enter a list, sort it, filter it, total it,
    point one cell at another table, resize it). Every step that needed a feature the surface lacks
    is a finding, ranked broken if a person would expect it from the kind of thing it is. What got
    in the way is the work.

## The classes a person corrects by hand

21. **Where it sits.** For each control and mark, name the edge or the thing it belongs to. A pill
    placed loosely beside an unrelated control, a bell "a bit floating", a tool on the face that
    belongs on the bar (what you do to the thing) or the tray (what you do with what it holds), an
    inspector hovering over unrelated text instead of opening beside the work: each is a finding
    (`panels.md`, Everything is situated; `cards.md`, Chrome in use).
22. **Clipped and covered.** Run the geometry check first (`language.md`, rule 6): every visible
    control inside its container and the viewport, and on top at its own centre, at each width and
    zoom. Then by eye: a portrait whose head is cut, a menu row running past its menu, a specimen
    cropped by its frame, a value cut mid-glyph by a neighbour, a hover bar lying over the content
    it is about, a button something else lies over. Press each control that floats over the work, in
    every state of what it floats over.
23. **Close up, every state.** Take a 2× close-up of every state of every part that changed (at
    rest, pointed at, pressed, picked, focused, disabled, loading, error), in every theme, before
    the owner does. Line artifacts, a ring a pixel off, a seam between carrier and face, an icon a
    pixel off centre and a stroke too heavy are one pixel wide and do not show at 100 %. A
    correction of the owner's that a close-up would have caught is a look that was skipped.
24. **Off the scale.** Read the computed styles of the changed parts (the browser's inspector, or
    a script over the elements): every padding, gap, type size, radius, shadow, duration, easing,
    z-index and line weight is a step of the scale or a token (`language.md`, rules 1 and 7). A
    radius carried from one thing to its square neighbour, a scroll bar thicker than a line, a
    half-pixel type size, and a token name that resolves to nothing (the element quietly takes its
    parent's value, `css-traps.md`) are findings.
25. **Hit size at every zoom.** Measure each pressable thing's hit box on screen at the zooms the
    canvas shows controls: 24 px or more with a pointer, 44 with touch (`language.md`, rule 5;
    `canvas.md`). A close button that is fine at 100 % and 8 px at 30 % is a finding. Count the px
    between a control's glyph and the edge of its hover round: a round tighter than its glyph, or
    cramped icons against a rail's edges, is a finding.
26. **What a press grabs.** Press, drag and wheel on every part of the surface: the body of each
    kind of card, its bar, the gaps between bar buttons, a link, the paper. A left press that picks a
    card up from its body, a wheel that takes the page's scroll, a click that selects and opens at
    once, are findings (`canvas.md`).
27. **Every act answered.** Press each control, drop a thing in each place, start each action:
    each answers within a tenth of a second (a press presses, a drop lands, a place reacts once, a
    long action shows it has started). A press that does nothing visible until the work is done is
    a finding (`play.md`; `motion/principles.md`).

## The finer reads

28. **Rows.** Controls in a row share one height. Captions are short and sit in one place relative
    to their control. Figures align on the decimal and carry their unit once.
29. **Space.** Related things close, unrelated far. No hole beside a short column, no box inside a
    box inside a box. Measure padding against the scale; cramped is a finding as much as loose.
30. **Interaction.** Hover, press and focus on every control of the surface: the same lift, the
    same round, the same ring. A control styled differently from its siblings is a finding. Press
    states never play on a disabled control.
31. **Consistency.** The same thing drawn the same way across views (a section title, a pill, an
    icon button, an empty state, a menu, the way back). Search the code for the class or the
    component; if a view rolls its own, that is a finding, and so is every other view that rolled
    the same one.
32. **Motion.** Springs or durations from the project's motion tokens, inside the motion budget
    (`motion/standards.md`). Chrome slides from its edge; it never fades in. Nothing animates
    between panes or views that did not change because of a hand. What should already be there (a
    menu for a filled container) is there, not animated in. Reduced motion honoured: an end state
    at once and a still mark for a loop (`motion/review.md` for a full motion review).
33. **Words.** Plain and literal. A label names the thing, a button says what it does, an
    explanation is read once and then leaves (a first-run note with a way to see it again, not a
    paragraph under every heading). A section title set in capitals is a short noun phrase ("Lights,
    plugs and cameras"); a sentence goes in the lede under it. A menu row's description is a few
    words at most (`craft/words.md`).
34. **Narrow.** At the narrowest width the project names: decoration has left, secondary groups
    have their own row, nothing spills, the stage is re-framed. It is a composition of its own, not
    the wide one squeezed. Every control row wraps cleanly or stacks; touch targets are 44 px on a
    coarse pointer (`craft/adapt.md`).
35. **States.** Empty, loading, error, offline, unknown, "needs the desktop app", a stub. Each says
    what it is and what to do next. A stub says it is a stub; a stand-in is labelled a stand-in. A
    loading state keeps the layout and never blocks what already works; its mark is the one
    `project.md` names (`craft/states.md`).
36. **Honest numbers.** Every live number says its source (a machine, a sensor, a person, a model,
    a demo) and its age. An estimate says estimate. Nothing fabricated is drawn as live telemetry
    (`craft/data.md`, Honesty).
37. **Scroll and overflow.** No horizontal page overflow at the narrowest and the widest width; no
    text over text; plain vertical wheel over a canvas, a drawing or a sideways strip inside a page
    scrolls the page (`canvas.md`, Never take the scroll).

## Ranking and what follows a finding

Write each finding as one line: where, what is wrong, which rule ("the state is a thick outline",
"labels and values weigh the same"), not "looks dated". Write it as what a stranger sees, in plain
words, with the place it happens.

Rank findings: **broken** (unreadable, unreachable, covered, clipped, misleading, a job its kind
promises and it cannot do), **loud** (a tell from `taste.md` or `review/tells.md`), **loose**
(off-grid, off the scale, unaligned, inconsistent), **minor**. Fix in that order. How these line up
with a full review's P0 to P3 is in `review/rubric.md`.

Every finding, and every correction a person makes, is then hunted across the product: search for
the same selector, component, token or look on every other surface, and fix the siblings in the
same change. A finding a pass caught late is a line added to this chapter, so the next look catches
it first (`language.md`, rule 12).

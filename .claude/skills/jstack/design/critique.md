# Critique: judging the picture

Use this on screenshots, never on the code. Make each pass alone.

1. **One second.** Glance, look away. What did you see? It should be the object (the chart, the
   model, the route), not the chrome.
2. **Squint.** The surface should fall into a few masses with clear steps: ground, carriers,
   faces, one dark element each. Many similar masses means everything is medium.
3. **Outlines.** Count the borders thicker than 1 px and the things framed in ink or accent. Each
   needs a reason; state and selection are not reasons.
   Then, with something held (a line dragged, a card carried): is the guide a hairline, whole
   from end to end, lighter where it crosses a surface, and the only thing lit (`guides.md`)?
4. **Edges.** Follow the left edge of text down a card, then across cards. Two or three x
   positions, reused. Then check each container's insets: equal, on the 4 px grid.
5. **Type.** Cover the labels: are the figures still readable as the content? Cover the figures:
   are the labels clearly secondary? Count sizes and weights on one card (three and two).
6. **Icons.** Same family, same stroke, sized to their text, optically centred in their boxes,
   each matched by a word somewhere.
7. **Colour.** Name what each hue means. A hue with no meaning goes. Then view in greyscale: is
   every state and kind still told apart?
8. **Trace a lane.** Bay to bay without crossing a card; tags readable; the flow's story told by
   its tags alone.
9. **The grab test.** Where would you hold each thing? Where would you drop it? If you have to
   read to know, the form is not doing its job.
10. **At rest.** Is anything moving that has no work to show? Stop it.
11. **Zoomed out.** At half size: do cards still read as kind, title and state? Do bays still
    line up?
12. **Night.** The same passes in the dark theme. Tone steps must survive; shadows usually do not.
13. **Ours, and real.** Every control is one of the product's own (no raw range input, native
    select or `title` tooltip). No label above a heading that says what the heading says, and no
    heading over two lines. Every chart, number and name has data behind it; unknown says unknown.
    Nothing moves unless a person moved it or something arrived.
14. **Cover the name.** Could this be any product's screen? Then the object is missing; add more
    of the thing, not more style.
15. **At rest, then in use.** Take the pointer away, then bring it back. Findings to catch
    (`sections.md`, `cards.md`):
    - a stack that reads as a pager (identical blank edges, a counter and arrows, no way to lift one off by hand), a primitive whose chrome is taller, roomier or another colour than the reference card's (put two side by side with their chrome out and compare heights, button sizes and icon colour), chrome that slides in over a surface whose name a person needs at rest (a container's head
      that appears only under the pointer, or slides down from the top);
    - a primitive whose features sit in a row inside its face, or in a bar of their own, instead of
      sliding out below as its tray;
    - tools of different kinds in one undivided bar (what you add beside who works here beside what
      runs here);
    - a box, pill or shadow round tools that are about the surface they sit on.
16. **Hold it.** Pick a thing up and carry it slowly across its surface. Finding to catch: a guide
    shown where it cannot act, or before the hand is there (every drop place drawn on pickup, both
    sides lit when one is near) (`guides.md` 10).
17. **Open every menu and every list.** Findings to catch (`panels.md`):
    - a menu taller than one page, or one that scrolls inside itself;
    - a menu over a thing's bar that lists what can be added, or a menu over the paper that lists
      the thing's own settings;
    - two lists of the same things side by side;
    - a list in the side menu that shows only some of what the person belongs to, with no word on
      where the rest are;
    - an action missing with no word on why, where a person would look for it (merge on a pick that
      is not a rectangle);
    - a card with no way to tell who put it there, or a note about one card left as a card beside it.
18. **Leave every overlay.** Open each thing that covers the surface, then leave it by Esc and by pointer. Findings
    to catch (`panels.md`, Anything that takes over the screen): no words on how to leave, or a lone ✕ far from the eye;
    Esc that does nothing, or closes the overlay under the one on top; the camera, the selection or the keyboard
    somewhere else afterwards.
19. **Pick every kind of thing, close up.** On anything made of cells or rows, pick one, a block, a whole row, a whole
    column and all of it, and look at each at 2× (`tables.md`). Findings to catch: a ring a pixel off its lines; a
    rounded ring on square cells; a pick that lights something other than itself (every column letter for one row); a
    second outline or a darker block inside the pick; a ring thinner or doubled at the surface's edge; "the one you
    are on" drawn as a plate over the surface instead of as picked.
20. **Do the whole job on it.** Use the surface for the work a person brings to it (a table: enter a list, sort it,
    filter it, total it, point one cell at another table). Every step that needed a feature the surface lacks is a
    finding, ranked broken if a person would expect it from the kind of thing it is.

Rank findings: **broken** (unreadable, unreachable, misleading), **loud** (a tell from `taste.md`),
**loose** (off-grid, unaligned, inconsistent), **minor**. Fix in that order. Write the critique as
what a stranger sees, in plain words, with the place it happens.

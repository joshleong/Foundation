# Guides: lines that show while a hand adjusts

Read this before drawing a line that exists only while something is adjusted: the boundary a resize
moves, a snap line, a drop line, an alignment line. It is not an object and never competes with
one. The owner's words (2026-12-07, on the line a container's resize moves): "too strong, it should
be a thinner blue line, it should also be very light and possibly dashed when showing over a section
that is inbetween it, and it should be contiguous."

## The rules

1. **A hairline.** 1.5 px on the screen at any zoom (the 1.5 step of the line-weight scale,
   `language.md`; divide by the zoom; do not floor it in world pixels, which thickens it as the
   camera comes in). No ring, no halo, no glow, no second shadow. The 3 px line with a 3 px ring it
   replaced read as a bar across the board.
2. **Whole.** It shows everything that will move, from the first point to the last with no gap.
   It does not stop at a surface it crosses, and no card may cover part of it: it is drawn above
   the surfaces and their contents, below its own handle and below anything lifted or expanded,
   on its own named layer (`language.md`, rule 2).
3. **Solid where it divides, dashed where it only passes.** On the ground it runs along (the road
   between containers) it is solid, the focus colour at about 60 %. Across a surface it does not
   divide (a container that spans the boundary, a card in the way) it is dashed, 4 px on and 4 off
   on the screen, at about 30 %. The dash says "this passes through here; it is not an edge of
   this thing". Each tone is a token named for the role (for example `--adjust-line` and
   `--adjust-line-through`), never a mix written at the point of use.
4. **One thing lights.** The guide is the whole lit state. Do not also light, thicken or recolour
   the element under it; two lit things on one line read as one thick, uneven line.
5. **Never scale a line.** `transform: scale()` on a line scales its length with its thickness: it
   grows past both ends, across neighbours it has nothing to do with. Thickness is a width.
6. **Picked is the same line.** A guide held in a selection is the same hairline in the selection
   colour, with at most a soft edge of its own width. It does not get thicker.
7. **The hand is bigger than the line.** The grab area stays 14 px or more across on screen and
   carries the handle; with a coarse pointer it grows to the touch size. The line takes no pointer
   events. Thin is how it looks, not how it is caught.
8. **It comes and goes with the hand.** A quick fade in when the pointer arrives or the drag
   begins, gone when it ends. Nothing about it moves at rest.
9. **Night.** The same line in the night's focus tone (where night's focus colour is white, the
   white), in every theme the product has. Check the dashed part over the darkest surface it can
   cross: it must still be seen, and still be faint.
10. **Only where and when it can act.** The owner (2026-12-09, on docking a card to a container's
    side): "I'd prefer for it to be something that is really at the edges of a section when dragging
    items, and only reveals itself when you drag a primitive the edge of the section." A drop guide
    is not a map of every place a drop could go, shown on pickup. Picking a thing up shows nothing;
    a guide appears only when the held thing enters the thin band where that drop would happen, only
    for that place (one side, not both), and goes the moment it leaves. The place a drop lands
    anyway (back in the flow) needs no guide.

## Measuring one

In a real browser, at two zooms and in every theme: every piece is 1.5 px across on the screen;
each piece starts where the last one ended; the first and last reach the ends of what moves; the
pieces over a surface are the dashed kind and the others are not; nothing else on the line changed
colour or size when it lit. Then look at a 2× close-up where the line leaves the ground and crosses
a card with real content (a live app, a dark one). For a drop guide, pick the thing up and hold it
in the middle of its surface: nothing should show. Then carry it into each edge band in turn: only
that edge's guide shows.

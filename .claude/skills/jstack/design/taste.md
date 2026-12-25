# Taste

Read this whole before drawing or judging anything in an owner's product; every other chapter in
`design/` assumes it. The owner is a designer. These are his preferences, taken from his own earlier
work (a forecasting tool, a warehouse operations map, a card game's table) and from what he has said
in review. Where a line is his, it is quoted. Nothing here is a brand's: no image, name or code of
the references is kept in a repository. The numbers below are steps of the default scale in
`language.md`; a project's own scale (`project.md`) replaces them step for step.

## What the work is

Form Industries' tools show real things: buildings, trusses, machines, films, runs of work. The
interface is a **twin** of the thing, not a form about it. So:

1. **The object leads.** A card about a truss shows the truss. A card about a run shows the run.
   Chrome is what you hold the object by.
2. **Physical, not decorative.** Things have weight, edges, a place they rest and a place they go.
   A drag has inertia, a drop has a landing, a deletion has somewhere it went. Physicality is
   behaviour and structure; it is never gloss or glass for its own sake. Light is allowed where it
   behaves like light: a living grain field that breathes and follows the hand (`atmosphere.md`).
3. **A factory, not a diagram.** A flow is a floor where work moves: bays, lanes, carriers,
   queues. "More like playing a factory game than doing a creative flow system."
4. **Quiet at rest, alive in use.** Nothing moves until something happens. Then what moves is the
   work itself.
5. **Thoughtful detail over effect.** Icons, padding and type are where the quality is. Every
   inset, every size and every icon is chosen, on one grid, and the same choice is made the same
   way everywhere.
6. **Room for fun.** One real delight per surface, earned by an action (a trash that is a portal
   to a galaxy you can open later). See `play.md`.
7. **Whole, not a sample.** A thing is what a person expects of its kind. A grid of cells is a
   spreadsheet; a list is all of it, in order; a picture can be fitted, cropped and stacked. A
   surface that offers less than its kind either builds the rest or says on screen what is missing
   (`language.md`, rule 11).

## The house style

- **Light first.** Light grey ground, white work surfaces, ink text. Night is designed second and
  checked always, side by side with day (`language.md`, rule 9).
- **Two tones make a card:** a light grey *carrier* you grab, a white *face* that holds the work
  (`cards.md`). Depth comes from that step in tone and a hairline, with at most one soft shadow.
- **Colour is information.** A hue means a kind of data, a state or the one route in question.
  A typical screen is under 5 % coloured pixels. One accent, for the action in hand.
- **Lines are thin.** 1 px hairlines for structure, 1.5 to 2 px for a wire, never more for a
  border. State and selection are never a thick outline (see Tells). A line that shows only while
  a hand adjusts something is a guide: thinner and lighter still (`guides.md`).
- **One ring.** What is picked wears one ring, 1 px, drawn once on its own lines, in the shape of
  the thing (square where the cell is square), the same ring on every kind of thing. Keyboard focus
  is a second drawing of its own, and nothing wears both at once (`tables.md`, What is picked).
- **Type does the hierarchy.** Figures are large, tabular and dark; their labels small and muted;
  units smaller and muted beside the figure. Identifiers are mono. Two weights on a card (regular
  and semibold) and at most three sizes.
- **One icon family,** one stroke weight, sized to the text beside it (14 px beside 12 and 13 px
  text, 16 beside 14 and 16). An icon stands for a noun or a verb the label also says. No icon in a
  tinted circle, no emoji.
- **A 4 px grid.** Every inset, gap and size is a multiple of 4 (2 for hairline corrections).
  Insets inside one container are equal on all sides unless a rule says otherwise.
- **Chips carry facts.** A small chip is an icon and a value ("4/12", "AGV-019", "82 %"), on the
  carrier's tone or the face's with a hairline. Chips sit in rows on one baseline, never wrap
  mid-chip.
- **Chrome is on call, and it is one chrome.** A card's tools come out when a hand is on it and
  slide from the edge they belong to; they never fade in. Every kind of card wears the same bar and
  tray, at the reference card's size, drawn by one shared component (`cards.md`, Chrome in use).

## Tells: what a generated interface does, and what to do instead

The full catalogue, with every tell and its replacement, is `review/tells.md`. These are the ones
the owner's work draws most often.

| Tell | Instead |
|---|---|
| A thick dark outline for selected, running or done | A tone step on the carrier, the one 1 px ring at most, and a mark in the head |
| A coloured stripe down a card's edge | The state's mark and word in the head |
| A coloured side line on a chosen row | A chosen option is a full fill; a picked thing wears the ring |
| A ring that is rounded on square cells, a pixel off its lines, or drawn twice | One ring, on the grid lines, square on square, drawn once (`tables.md`) |
| Picking one thing lights others (a row lights every column letter) | A pick outlines only itself |
| Dots stuck on a card's edge as ports | Bays: the card's own form extended (`flow.md`) |
| Every wire the same line | Kind is colour, route is dash, condition is a tag on the line |
| Labels and values in one size and weight | Value dark and large, label small and muted, unit beside |
| An icon in a tinted circle on every row | The icon alone, in ink or muted, at text size |
| Shadows stacked for depth | One tone step and a hairline; one shadow on what is lifted |
| Gradients, glows, glass on work surfaces | Solid tokens; glass only over imagery, a canvas or video; a hero or empty state may carry a living grain field (`atmosphere.md`) |
| A liquid, metaball or glow effect on one button and not its siblings | One treatment for every control of a kind, or none |
| A thick, ringed bar for the line being dragged; a guide that stops at a card or hides behind one | One hairline, whole, dashed and lighter where it crosses a surface (`guides.md`) |
| A line made bolder with `scale()` | A width: a scaled line grows past its ends |
| Paddings of 6, 10, 14 or 18 mixed next to each other | The 4 px grid, equal insets |
| A hover round tighter than its glyph | A round with room on every side, the same on every icon control |
| Type under 10 px; half sizes (11.5, 13.5) | The scale's steps; 11 px is the floor for anything read |
| Everything a pill | The corner scale: control, card face, carrier; a pill is for a fact or a toggle, and then a generous one (`atmosphere.md`) |
| A card inside a card, a box inside a box | One face; groups by nearness and a hairline (`panels.md`) |
| A section title that is a sentence | A short noun phrase; the sentence goes in a lede under it |
| Each kind of card with a chrome of its own (heights, buttons, icon colours) | The reference card's bar and tray on every kind |
| Chrome that fades in; a menu that animates open where it should already be there | A slide from its own edge, or nothing |
| Motion at rest (pulsing, shimmer, a loop that keeps going under reduced motion) | Motion only when work moves or a hand acts; a still mark under reduced motion. The one exception is an atmosphere’s slow breath, which holds still under reduced motion (`atmosphere.md`) |
| A control under 24 px on screen (a 16 px close, an 8 px handle at a far zoom) | A hit pad to 24 px, on screen, at every zoom (`canvas.md`) |
| Upright labels floating over an isometric scene | In floor mode everything lies on the scene's planes, with one matrix (`floor.md`) |
| A decorative banner, reticle or stock picture | The person's work, a live preview, or an honest empty state (`panels.md`) |
| Invented numbers and lorem | The object's real data, or an honest empty state |
| A surface that does part of its kind's job and says nothing of the rest | The whole job, or a line saying what is not built |
| Restraint that removes the product | Quiet chrome and a rich object: more of the thing, less of the kit |

The last row matters most. Taking ornaments away is half the job. The other half is substance:
the visualization, the figures and the one thing to do next.

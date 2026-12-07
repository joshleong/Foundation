# Taste

The owner is a designer. These are his preferences, taken from his own earlier work (a forecasting
tool, a warehouse operations map, a card game's table) and from what he has said in review. Where a
line is his, it is quoted. Nothing here is a brand's: no image, name or code of the references is
kept in a repository.

## What the work is

Form Industries' tools show real things: buildings, trusses, machines, films, runs of work. The
interface is a **twin** of the thing, not a form about it. So:

1. **The object leads.** A card about a truss shows the truss. A card about a run shows the run.
   Chrome is what you hold the object by.
2. **Physical, not decorative.** Things have weight, edges, a place they rest and a place they go.
   A drag has inertia, a drop has a landing, a deletion has somewhere it went. Physicality is
   behaviour and structure; it is never gloss, glass, glow or a gradient.
3. **A factory, not a diagram.** A flow is a floor where work moves: bays, lanes, carriers,
   queues. "More like playing a factory game than doing a creative flow system."
4. **Quiet at rest, alive in use.** Nothing moves until something happens. Then what moves is the
   work itself.
5. **Thoughtful detail over effect.** Icons, padding and type are where the quality is. Every
   inset, every size and every icon is chosen, on one grid, and the same choice is made the same
   way everywhere.
6. **Room for fun.** One real delight per surface, earned by an action (a trash that is a portal
   to a galaxy you can open later). See `play.md`.

## The house style

- **Light first.** Light grey ground, white work surfaces, ink text. Night is designed second and
  checked always.
- **Two tones make a card:** a light grey *carrier* you grab, a white *face* that holds the work
  (`cards.md`). Depth comes from that step in tone and a hairline, with at most one soft shadow.
- **Colour is information.** A hue means a kind of data, a state or the one route in question.
  A typical screen is under 5 % coloured pixels. One accent, for the action in hand.
- **Lines are thin.** 1 px hairlines for structure, 1.5 to 2 px for a wire, never more for a
  border. State and selection are never a thick outline (see Tells). A line that shows only while
  a hand adjusts something is a guide: thinner and lighter still (`guides.md`).
- **Type does the hierarchy.** Figures are large, tabular and dark; their labels small and muted;
  units smaller and muted beside the figure. Identifiers are mono. Two weights on a card (regular
  and semibold) and at most three sizes.
- **One icon family,** one stroke weight, sized to the text beside it (14 px with 12 to 13 px
  text, 16 with 15). An icon stands for a noun or a verb the label also says. No icon in a tinted
  circle, no emoji.
- **A 4 px grid.** Every inset, gap and size is a multiple of 4 (2 for hairline corrections).
  Insets inside one container are equal on all sides unless a rule says otherwise.
- **Chips carry facts.** A small chip is an icon and a value ("4/12", "AGV-019", "82 %"), on the
  carrier's tone or the face's with a hairline. Chips sit in rows on one baseline, never wrap
  mid-chip.

## Tells: what a generated interface does, and what to do instead

| Tell | Instead |
|---|---|
| A thick dark outline for selected, running or done | A tone step on the carrier, a 1 px ring at most, and a mark in the head |
| A coloured stripe down a card's edge | The state's mark and word in the head |
| Dots stuck on a card's edge as ports | Bays: the card's own form extended (`flow.md`) |
| Every wire the same line | Kind is colour, route is dash, condition is a tag on the line |
| Labels and values in one size and weight | Value dark and large, label small and muted, unit beside |
| An icon in a tinted circle on every row | The icon alone, in ink or muted, at text size |
| Shadows stacked for depth | One tone step and a hairline; one shadow on what is lifted |
| Gradients, glows, glass on work surfaces | Solid tokens |
| A thick, ringed bar for the line being dragged; a guide that stops at a card or hides behind one | One hairline, whole, dashed and lighter where it crosses a surface (`guides.md`) |
| A line made bolder with `scale()` | A width: a scaled line grows past its ends |
| Paddings of 6, 10, 14 mixed | The 4 px grid, equal insets |
| Everything a pill | The corner scale: control, card face, carrier |
| Motion at rest (pulsing, shimmer) | Motion only when work moves or a hand acts |
| Upright labels floating over an isometric scene | In floor mode everything lies on the scene's planes, with one matrix (`floor.md`) |
| Invented numbers and lorem | The object's real data, or an honest empty state |
| Restraint that removes the product | Quiet chrome and a rich object: more of the thing, less of the kit |

The last row matters most. Taking ornaments away is half the job. The other half is substance:
the visualization, the figures and the one thing to do next.

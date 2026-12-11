# Canvases and viewports

Read this before building or changing anything a person pans and zooms: a board of cards, a node
flow, an isometric floor, a drawing, a map, a timeline, a 3D or CAD viewport, a sideways strip. It
holds what a press, a drag and a wheel do there, what keeps its size as the camera moves, and what
a canvas inside a page owes that page. What lies on the canvas is in `cards.md`, `sections.md`,
`flow.md` and `floor.md`; how a held thing moves is `motion/gestures.md`; the layout of the chrome
round a canvas is `craft/layout.md`.

## What a press grabs

The owner, 2026-11-17: "left mouse is always grabs, where it really should only grab on the grid, or
a top handle of a section or a menu."

- **A left press grabs only what is meant to be held:** the canvas's own ground (to pan or to draw a
  pick box, as the project decides, and the same everywhere), a card's handle (its bar, or a grip
  that comes up in its corner), a container's head. A press on a card's body belongs to the body:
  a button, a link, a caret, a text selection, a video's play.
- **A press between two buttons of a bar, or on a link in a bar, is not a grab.**
- **A click selects; a second, named act opens.** Nothing takes over the screen because it was
  picked (`panels.md`, Anything that takes over the screen).
- **Every way to move a thing has a keyboard way.** Arrow keys move the pick between neighbours or
  nudge it on the grid; everything reachable by pointer is reachable by key.

## The wheel and zoom

- **A canvas that is the whole app** decides what the plain wheel does (pan, or zoom to the
  pointer) and keeps it the same on every canvas of the product. The zoom modifier (Ctrl or Cmd
  with the wheel) and a pinch always zoom, to the pointer.
- **A card's own content scrolls by a modifier,** not the plain wheel, when the canvas owns the
  wheel. A card with more than fits shows a small mark when the pointer rests on it, saying how to
  scroll it ("Alt + scroll to scroll through this card"), which can be dismissed for good and stops
  showing once the person has used it.
- **Never take the scroll.** A canvas, a drawing, a 3D view or a sideways strip that sits inside a
  scrolling page lets the plain vertical wheel scroll the page. Zoom takes the modifier or a pinch,
  and the first time a person wheels over it without one, a hint says so. A page whose scroll stops
  dead over a canvas is broken.
- **Zoom to the pointer,** with a fit-all and a back-to-100 % key, and the zoom shown where the
  person can read and set it.

## What keeps its size as the camera moves

- **Chrome does not scale with the canvas.** Bars, trays, handles, labels on handles, the pick ring
  and the focus ring keep their screen size; the work scales.
- **Lines are drawn in screen pixels.** A hairline, a guide or a ring is its weight on screen at
  every zoom: divide by the zoom, never floor it in world pixels (`guides.md`, rule 1).
- **Hit size is on screen.** A control on the canvas is at least 24 px on screen (44 with touch)
  at every zoom where it is shown. A close button drawn at 26 px is 8 px at 30 %: give it a hit pad
  that grows as the zoom falls, or hide the control below the zoom where it can be hit
  (`language.md`, rule 5).
- **Words have a floor.** A label whose size on screen falls under 11 px is scaled up or hidden,
  never left to be squinted at; it is never stood upright over a tilted scene to rescue it
  (`floor.md`).
- **Zoomed out, a card still reads** as its kind, its title and its state (`critique.md` 11).

## The camera

- **The camera is never a scene.** It moves because a person moved it or asked to go somewhere
  (fit, a link to a thing, back from an overlay). It does not drift, sway or fly about on its own.
- **Opening something does not move the camera;** leaving it puts the camera back exactly where it
  was, with the same pick.
- **Other people's changes land without moving your view.** What arrives from someone else appears
  in place; it never pans or zooms the person who is working.
- **Reduced motion:** camera moves are instant; nothing idles (`language.md`, rule 8).

## Layers

A canvas stacks more layers than any other surface: the ground, wires and their road beds, cards,
a lifted card, guides, chrome, menus, overlays. Each is a named layer in the project's order
(`language.md`, rule 2): wires sit under containers at rest; a guide sits above surfaces and below
its own handle and anything lifted; a menu sits above every card. A raw number on a canvas layer is
how a menu ends up under the card it belongs to.

## Performance

A canvas holds its frame rate at the largest board the project expects, while dragging, zooming
and while work runs. The measures and the fixes are `craft/performance.md` (Canvases and 3D) and
`motion/performance.md`. A canvas that animates is held to the project's frame gate where it has
one.

## Check

- Press on the body of each kind of card: did anything pick up that should not have?
- Wheel over the canvas with and without the modifier, and over a card with more than fits: does
  each do what the project says, the same on every canvas?
- On a canvas inside a page: does the plain wheel still scroll the page?
- At the farthest zoom where controls show: measure the smallest hit box on screen.
- At two zooms: is every hairline, guide and ring the same weight on screen?
- Open something and leave it: is the camera where it was, with the same pick?

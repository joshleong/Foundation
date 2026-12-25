# CSS traps

Read this when a look does not change after an edit, when a rule seems to be ignored, when a value
comes out different from what was written, or before writing styles for rings, shadows, layers,
motion or a canvas. Each trap below cost a session time once. Each says what happens, why, and what
to write instead. The craft of how things should feel is `engineering/design-engineering.md`; this
is the list of ways CSS quietly does something else.

## First: find the rule that is drawing it

When a look does not change, a later or more specific rule is winning. Read the computed style on
the real element (the browser's inspector, or `getComputedStyle` in a script) and find the rule that
sets it, before writing a third rule over the first two. An `!important` in the code is the trace
of an earlier fight of this kind; a new one is a finding, not a fix.

## Values that void a whole declaration

- **A name in `var()` that resolves to nothing.** Inside a shorthand (`font`, `border`,
  `background`, `box-shadow`) an unresolved name with no fallback makes the whole declaration
  invalid at computed time. The property then takes its inherited value or its initial one: a
  `font` written with a missing font token quietly takes the parent's font, with no warning. Every
  name resolves (`language.md`, rule 10).
- **A derived alias inherited across a scoped theme container.** A custom property defined on
  `:root` as `--field: var(--paper)` resolves at `:root` and inherits its computed colour down the
  tree. Setting `--paper` on a nested `[data-theme="dark"]` specimen column does not re-evaluate
  `--field`: child inputs inherit the light root's computed background unless the derived alias is
  re-declared on the scoped container.
- **A shadow token composed into a list of rings.** `box-shadow: 0 0 0 1px var(--line),
  var(--shadow)` with the shadow token set to `none` voids the whole list, ring included, because
  `none` is not a shadow in a list. A flat shadow token is `0 0 0 0 transparent`, never `none`.
- **A half-written shorthand.** `font: 13px var(--font-body)` also resets line height, weight and
  style to their initial values. Write the shorthand whole or use the longhands.

## Rings, borders and lines

- **A border added on pick moves the content.** A border takes layout space: a cell that gains a
  1 px border when picked shifts its text by a pixel. Draw a pick with an outline, an inset shadow,
  or a separate overlay, or keep a transparent border of the same width at rest.
- **A ring drawn by each cell sits a pixel off.** Two of a cell's four grid lines belong to its
  neighbours, so a ring drawn per cell lands beside the grid on two sides. Lay one ring over the
  lines (`tables.md`, rule 2).
- **A hover `border-color` on a thing with `border: 0` does nothing.** There is no border to colour
  until a rest border (a width and a style) is set.
- **A line at a fractional position is smeared.** A 1 px line placed on a half device pixel is
  drawn as two faint pixels. Snap rings and lines to device pixels (round the position times the
  device pixel ratio, then divide).
- **`scale()` on a line.** It scales the line's length with its thickness, past both ends. A width
  is a width (`guides.md`, rule 5).
- **An SVG stroke under a transform scales with it.** A line on a zoomed canvas thickens as the
  camera comes in. Give it `vector-effect: non-scaling-stroke`, or divide its width by the zoom.

## Layers and clipping

- **`z-index` works only on a positioned element, a flex item or a grid item.** On anything else
  it does nothing.
- **A new stacking context traps its children.** `transform`, `opacity` under 1, `filter`,
  `will-change` on one of those, `isolation: isolate` and a few others make an element a stacking
  context: no child's `z-index` can lift it above something outside its parent. A menu inside a
  transformed card cannot rise above the next card. Render menus, tips and overlays in the top layer
  or a portal at the root, on their named layer (`language.md`, rule 2).
- **`overflow: hidden` or `auto` on an ancestor clips a menu** positioned inside it. The same
  portal is the fix, not a larger container.
- **A transform on an ancestor makes `position: fixed` relative to that ancestor,** not the
  viewport. A fixed bar inside a transformed canvas moves with the canvas.
- **`elementFromPoint` skips anything with `pointer-events: none`.** A decorative layer that lies
  over a button passes a hit check and still hides it from the eye. Check what is drawn on top as
  well as what takes the press.
- **A raw `z-index` shared by unrelated layers** (two different things both at 900) is decided by
  the order the files load in, which changes when a file moves.
- **Stacked `backdrop-filter` layers.** Putting `backdrop-filter` on glass children, modals or
  drawers over a large animated or panned layer creates nested blur passes, darkens seams and
  stalls frame time. Restrict blur to an enumerated list of top-level chrome surfaces, disable it
  over heavy canvas views, and hold the total count with a ratchet.

## Sizing

- **A padded `height: 100%` child inside a fixed-height, `overflow: hidden` card** needs
  `box-sizing: border-box`, or its padding pushes its bottom past the card and is clipped.
- **`grid-row` does nothing inside a flex column.** It applies only to a grid item.
- **A flex child will not truncate** with an ellipsis until it has `min-width: 0` (or `min-height:
  0` in a column); its minimum size is its content's by default.
- **A row of page tabs that can overflow** fades under its neighbours at the edge (a mask), never
  cuts a word in half.

## Motion

- **Springs that write an inline `transform` override CSS `transform`.** When a script moves a card
  by `transform`, CSS hover and press use the independent `translate` and `scale` properties, which
  compose with it instead of fighting it.
- **A reduced-motion rule that sets only the duration** leaves every `infinite` animation cycling at
  that tiny duration: a phase that jumps each frame, not a stop. Set `animation-iteration-count: 1`
  as well (`language.md`, rule 8).
- **`transition: all`, or a transition on `color` or `background`,** animates every theme change
  and every token change as a flash across the screen. Name the properties that should move, and
  transition colour on a theme switch only where the switch is designed to ease.
- **Chrome that fades with `opacity`** reads as hesitant and leaves a half-visible control that can
  still be pressed. Chrome slides from its edge (`cards.md`, Chrome in use).

## Controls

- **`outline: none` on focus with nothing in its place** removes the keyboard's only sign of where
  it is. A rule that removes an outline names the focus token's drawing in the same rule, on
  `:focus-visible` (`language.md`, rule 3).
- **The `title` attribute** shows a native tip after a long delay, unstyled, not on touch and not
  on focus. Use the product's own tip.
- **A native `select` or range input** draws the platform's control, not the product's, and differs
  per system. Use the product's own control.
- **A hover rule outside `@media (hover: hover)`** sticks on touch screens after a tap. Gate
  hover-only visuals.
- **A press scale on a disabled control** says it can be pressed. Exclude `:disabled` and
  `[aria-disabled="true"]` from press states.
- **A link restyled as a button that sets `location` from script** loses the link's open-in-new-tab,
  its status bar address and its keyboard behaviour. A link that should look like a button keeps its
  `<a>` and takes the button's class.

## Inline styles

A number written in an inline style (a `style` attribute or prop in a component) escapes every ratchet,
every token and every theme. Sizes, colours and durations go in the stylesheet on tokens; an inline
style carries only a value computed at run time (a position, a measured width), and even then the
units it is computed from are tokens.

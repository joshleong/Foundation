# Colour

Use this when colour on a surface does not say what it means: a hue with no job, a state told by
colour alone, an accent spent on decoration, text that fails contrast, a night theme that is the
day theme inverted. In a tool, colour encodes action, selection, state, kind of data and where you
are; rarity gives an accent its force. Colour lives on tokens only. `design/taste.md` holds the
house style (light first, colour is information, under 5 % coloured pixels, one accent for the
action in hand); `project.md`, "Design", names the tokens and any colour a rule fixes for this
product.

## Mode

- **Operate and Read:** colour encodes action, selection, state, wayfinding and reading hierarchy.
  Restrained is the floor; one surface can earn more (a report whose one category colour carries
  it).
- **Experience:** the object's own colour leads; chrome stays neutral so it does not compete.

Keep confirmed brand and semantic conventions. Do not replace a look under the name of colouring
it; a new look is `design/craft/shape.md`.

## Audit before choosing

Read the project's design document, the tokens, the themes and representative states. Find:

- which colours are confirmed commitments;
- the current roles for surfaces, text, action, selection and state;
- places where grey hides hierarchy or state;
- contrast failures and meaning carried by colour alone;
- what the night theme and the data colours need;
- whether the task asks for more colour or a new identity.

Ask only when a binding decision cannot be inferred.

## Roles, not swatches

Build the palette as roles. A role is what a colour is for; a theme maps each role to a value.

- **Ground and surfaces:** the canvas or page ground; the carrier (chrome you hold things by); the
  face (where the work sits); a raised step for what is lifted.
- **Text:** primary ink; secondary (muted); tertiary (faint, for placeholders and disabled); text on
  the accent.
- **Lines:** a hairline for structure; a stronger line for inputs and the header rule.
- **Action, focus and selection:** the accent for the one forward action; the focus ring; the
  selection tint and ring.
- **State:** success, warning, error and information, each with a strong value for marks and text
  and a soft value for backgrounds.
- **Data:** categorical series, and sequential or diverging ramps when needed
  (`design/craft/data.md`).
- **Kinds the product names:** a colour that always means one thing (an agent, a formula wire, a
  live feed), fixed by the project and never reused for anything else.

A screen's chrome takes a second neutral for sidebars, toolbars and panels, a step cooler or warmer
than the work surface. Neutral grey is valid when it fits the look; tint neutrals toward the brand
hue only when it makes the surfaces cohere.

## Tokens only

- No colour value in a component that is not a token or derived from one. A value the system lacks
  is added to the tokens, named for its role, with its night value, in the same change
  (`playbooks/design.md` step 7).
- Semantic tokens point at primitive ones. A theme change remaps the semantic roles; a component
  never asks which theme it is in.
- Prefer explicit colours over chains of translucent layers. Alpha makes contrast depend on what
  sits behind it, and a tint over a tint over a tint is unpredictable in the other theme.
- Use the project's colour space. For a new palette on the web, OKLCH lets lightness and chroma be
  adjusted predictably; hue comes from the product's meaning, not from a category habit.

## State colours

A tool needs a full state vocabulary, applied the same way everywhere:

| State | How it shows |
|---|---|
| Hover | a tone step on the element's own surface |
| Focus | a visible ring in the focus colour, 2 px, offset from the element, on every focusable thing |
| Active (pressed) | a deeper tone step than hover, and a small press where the motion rules allow |
| Selected | the selection tint and a 1 px ring, the same on every kind of thing (`design/tables.md`) |
| Disabled | lowered contrast on text and icon, no hover; still legible enough to read why it is off |
| Loading | the element keeps its colour; progress shows by a mark, not by greying the work |
| Error | the error colour on the mark, the message and the field's line, with an icon and words |
| Warning | the warning colour on the mark and words; never the only signal |
| Success | the success colour on a short confirmation, quiet and brief |
| Info | neutral or the info colour, for facts that need no action |

- **State is never colour alone.** Every state also has a word, an icon, a shape or a position. A
  red border with no message fails a colour-blind person and a screen reader.
- **Heavy colour on inactive things is a fault.** Full-saturation fills on idle chips, inactive
  tabs or every row's status drown the one state that needs attention. A state colour shows as a
  small mark (a 6 px dot, an icon) and only where the state needs attention (`design/panels.md`).
- **A thick outline is not a state.** Selected, running and done are a tone step and a mark in the
  head (`design/taste.md`).

## Apply at system scale

- Let the strongest colour own one role or one region instead of scattering small accents.
- Keep the primary action easy to find; never spend its colour on decoration.
- On a coloured surface, derive secondary text from the surface's hue or the foreground, never a
  generic grey. Grey on colour looks washed out; transparency ties its contrast to whatever is
  behind it.
- Keep semantic meanings consistent, but respect the domain's conventions (in some fields red is
  "up") instead of assuming fixed hues.
- For data, distinct lightness, chroma, shape, label or pattern, so colour is not the only code.
- Decoration with no tie to hierarchy, state, content or the object is not a colour strategy.

## Day and night

- **Light or dark is chosen by the scene of use,** not by category. Write one sentence (who uses
  it, where, under what light) and let it decide which theme is designed first. `design/taste.md`
  says light first for this house; `project.md` may say otherwise.
- **Each theme is composed, never inverted.** In the dark theme, design surface elevation
  explicitly: raised things are lighter, not shadowed (shadows mostly vanish on dark grounds). Tone
  steps between ground, carrier and face must survive; check them.
- **Saturation drops in the dark.** A colour that works on white often vibrates on near-black;
  give each state and accent its own night value.
- **Follow the system setting** by default and let the person override it; remember the choice.
- **Check both themes for every change.** A token added for day without a night value is a bug.

## Contrast and perception

Check the computed foreground and background pairs, in every state and both themes:

| Content | WCAG AA minimum |
|---|---|
| Body text, labels, placeholders | 4.5:1 |
| Large text (24 px, or 18.66 px bold) | 3:1 |
| Controls, icons, focus rings, chart marks | 3:1 |

- Do not trust the eye. Measure, including hover and selected states, text over images, disabled
  text people still need to read, and overlays.
- Simulate the common colour-vision deficiencies (protanopia, deuteranopia, tritanopia) and view
  the surface in greyscale: every state and kind must still be told apart (`design/critique.md`,
  the colour pass).
- When deriving a ramp in OKLCH, vary lightness and lower chroma near white and black; a uniform
  high chroma at the extremes is out of gamut or garish.
- Windows high-contrast mode and forced colours replace your palette: check that focus, selection
  and state still show (`forced-colors: active`), using system colour keywords where needed.

## Browser surfaces

Theme what the browser would otherwise draw: text selection, the caret, scrollbars where the
platform allows, focus rings and link underline offset. A tool with a carefully tuned palette and a
default blue selection highlight looks unfinished.

## Verify

- Every colour has a stable role, and you can name it.
- Attention lands on the intended action, content or state.
- The palette holds in quiet, dense, interactive, error and empty states.
- Day and night are each composed, not mechanically inverted.
- Contrast and non-colour cues pass in every relevant state and theme.
- The surface is under the house's share of coloured pixels, or has a written reason.
- The result is recognisably this product, not a generic colourful treatment.

When the palette earns its place, finish with `design/review/polish.md`.

Source: adapted from impeccable reference/colorize.md, with parts of reference/operate.md, reference/new-work.md, reference/quieter.md and reference/craft-floor.md, Apache-2.0; changed for jstack.

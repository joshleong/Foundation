# Craft floor: the minimum any surface meets

Read this immediately before any edit to a surface a person sees, including a small refinement;
skip it for planning-only work. It is the floor, not the direction: the checks every surface passes
and the defaults it refuses, whatever its look. A pinned brief or the project's design document
overrides anything here except a ban (marked **ban**). Build to it without announcing it. Where the
project runs design gates that check these mechanically (`project.md`), act on their findings rather
than re-auditing by hand.

## Verify

Check all of these together in each look at the captures (the project's capture command, at every
width and theme `project.md` names). When the app cannot run, start from committed screenshot
fixtures or visual-regression baselines; check that they are current against the tokens, styles and
components, resolve conflicts, and compare the theme and variant captures.

- **Contrast:** body text and placeholders at least 4.5:1; large text at least 3:1; controls, icons,
  focus rings and chart marks at least 3:1. On a coloured surface, tint secondary text from that hue
  or the foreground; never grey.
- **Depth:** a shadow has an offset and a soft blur, and there is at most one on what is lifted
  (`design/taste.md`); a zero-offset coloured halo is decoration. Declare elevation once: a border or
  a shadow, not a hairline under a wide soft shadow on every card of a row.
- **Spacing:** tight groups, generous separation, more space above a heading than below it, every
  value on the grid, equal insets in a container. Check computed values, not the eye.
- **Type:** running text at a 45 to 75 character measure; functional text never under 11 px; clear
  steps between roles in size or weight; titles no more than two lines and balanced; tracking no
  tighter than -0.02 em on UI sizes; tabular figures where numbers line up or change. Test real text
  at every width and fix overflow (`design/craft/type.md`).
- **Motion:** quiet at rest; motion only when work moves or a hand acts; quick (150 to 250 ms for
  routine changes) with a natural ease-out from a visible start; no identical fade on every region;
  a reduced-motion path (`design/motion/`).
- **States:** hover, focus, active, disabled, loading, error and empty, plus real content, working
  controls, every supported window size and keyboard focus (`design/craft/states.md`).
- **Browser surfaces:** text selection, the caret, scrollbars where allowed, focus rings, link
  underline offset and tabular figures themed from the palette, not the browser's defaults.
- **Words:** the product's own language; every control names its action; every error names the
  problem and the recovery; no claim invented. Ask before replacing factual text
  (`design/craft/words.md`).
- **Coverage:** every requirement of the brief is present and findable within seconds.
- **Targets:** every interactive target at least 24 by 24 CSS px (44 on touch), even when its mark is
  smaller.

## Refuse

Defaults, not bans, except where marked: the brief can earn one back; unchosen, rewrite the element.
`design/review/tells.md` has the full list of what a careless or generated interface does.

Structure:

- Same-size cards of icon, heading and text, in a grid, as the structure of a screen. Nested cards
  are always wrong (**ban** on cards inside cards).
- The key-figure template: a big number, a small label, supporting stats and an accent, in equal
  tiles (`design/craft/data.md`).
- A kicker or eyebrow above a heading: a small, tracked or capitalised label sitting as its own block
  over a heading (**ban**: no brief earns it back; delete the label and let the heading speak). A
  group caption over a list of rows, with no heading under it, is a section label, not a kicker.
- Section numbers (01, 02, 03) unless the sequence is information the person needs (a step in a
  setup).
- A modal for a task that needs neither interruption nor protected focus.
- A card, box or pill around every group.

Surfaces:

- Gradient text (use weight or size).
- Glass and blur as decoration, rather than for a specific job the project names.
- A bar down one side of a rounded box (a one-sided border, an inset shadow or a pseudo-element), in
  any colour or state (**ban**). Use the state's mark and word in the head, a full hairline, a tint,
  or a leading icon.
- A thick outline for selected, running or done (**ban** in this house: `design/taste.md`).
- Hard offset shadows (`box-shadow: 4px 4px 0`) outside a look that is truly built on them.
- Sparklines, progress rings and soft-shadowed rounded rectangles standing in for content.
- Monospace as a "technical" costume rather than for code, data, identifiers or measurement.
- A display face in labels, buttons or data.
- Unicode glyphs or emoji standing in for icons. Icons come from one real family or authored SVG, in
  one stroke and weight (`design/taste.md`).
- An icon in a tinted circle or rounded tile on every row or above every heading.
- Geometric masks (a circle, a polygon, a radial cutout) approximating the contour of a person or an
  object in a photograph; derive a real matte or produce a cut-out asset.
- Light or dark chosen by category instead of by the scene of use (who, where, under what light).
- Loaded symbols as ornament (**ban**): emblems tied to militarism, supremacy or hate movements, or
  stylised variants of them; use neutral forms. Factual documentation stays as it is.

Materials:

- Real illustration or none. No sketch-style SVG scenes, "doodle" drawings or noise grain filters.
  Crisp geometric shapes, diagrams, animated linework and shaders stay allowed; shaded, perspective
  or figure-bearing pictures are assets, not geometry (`agents/design-asset-producer.md`).
- Backgrounds are surfaces, textured only from the product's world. Repeating stripes and decorative
  grid-line backgrounds need a real canvas, map, drawing or measuring surface under them (a grid the
  person places things on is such a surface).
- Faked physicality: CSS bevels, embossing, stamped-metal or chalk effects imitating a material the
  product does not have. Physicality in this house is behaviour and structure (`design/taste.md`).
- Claims and figures come from supplied truth; illustrative values are labelled as such.

The floor holds mechanics, not direction. With every check green, spend the surface on its object:
more of the thing, its real data, its one delight. When torn between refined and committed, commit.

Source: adapted from impeccable reference/craft-floor.md, Apache-2.0; changed for jstack.

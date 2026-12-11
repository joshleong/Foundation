# Interface type

Use this when the type on a surface does not carry its hierarchy: labels and values weigh the
same, sizes drift between screens, figures jump as they update, names are clipped mid-glyph, or a
panel's text runs the width of a wide window. Type in a tool carries information first, hierarchy
second and voice last. Improve it inside the established look; choosing a brand's faces is not
this file's work. `design/taste.md` holds the house rules (two weights and at most three sizes on a
card, figures large and dark, labels small and muted, identifiers in mono).

## Mode

- **Operate and Read:** stability, scanning and measure come first. One well-tuned family and a
  fixed role scale are usually right.
- **Experience:** type labels the object and gets out of its way.
- **Native:** follow the platform's text styles and its text scaling (`design/craft/adapt.md`,
  native section).

If changing the faces would create a new identity, that is `design/craft/shape.md` and a change to
the project's design document. Otherwise keep the confirmed families and improve their use.

## Two separate assessments

Run them apart; do not let the scan anchor the design assessment.

1. **Typographic assessment.** On representative screens and styles, answer each with a file, a
   selector or a computed value:
   - **Fit:** which faces, weights and roles are established? Do they fit the product, or are they
     unexamined defaults? Is every family needed?
   - **Hierarchy:** can title, section label, body, control, data and metadata be told apart at a
     glance? Are two neighbouring sizes or weights too close to carry different jobs?
   - **Scale and consistency:** is there a deliberate role scale, or a pile of arbitrary values? Is
     a role identical on every screen and in every state?
   - **Reading:** does running text keep a 45 to 75 character measure? Are line height, paragraph
     rhythm, contrast and tracking tuned to the face, width, language and surface?
   - **Stress:** what happens with long titles, translated text, zoom, narrow containers, a missing
     weight and a fallback face?
   - **Delivery:** are only used faces and weights loaded? Do fallback metrics and the loading
     strategy avoid invisible text and reflow?
2. **Mechanical scan.** Through the session's browser tool or the project's gates: every computed
   font size, weight and line height on the surface, counted and compared with the scale; any value
   off the scale; text under the floors below; tracking and line height out of range. Put both
   together before editing and note what each caught alone. A clean scan is a floor, not proof.

## Set the system

Before editing, state:

- the roles the interface needs;
- the intended contrast between neighbouring roles;
- the reading measure and the density;
- which faces and weights are authoritative;
- any performance, localisation or accessibility constraint.

Use the fewest roles and families that make the hierarchy unmistakable. Combine size, weight,
space and tone deliberately instead of asking size alone to do the work. Name roles and tokens for
their purpose (`--text-label`, `--text-figure`), not their value.

## The roles of a working screen

A typical tool needs about seven roles. Map every piece of text to one of them.

| Role | Job | Typical setting on a desktop tool |
|---|---|---|
| Region title | names a panel, dialog or page | one step above body, semibold |
| Section label | names a group inside a region | smallest UI size, regular, muted |
| Body | running text, descriptions, messages | the base size, regular |
| Control | buttons, inputs, menu rows, tabs | the base size or one step under it |
| Figure | the number a person came for | large, tabular, dark, semibold or regular |
| Metadata | times, counts, secondary facts | one step under body, muted |
| Identifier | IDs, paths, code, hashes | mono, at the control or metadata size |

A scale of 11, 12, 13, 15, 18 and one or two figure sizes covers most tools; the project's tokens
outrank these numbers. On a working screen the ratio between steps is 1.125 to 1.2. A larger jump
than that belongs only between a label and its figure.

## Sizes and floors

- **Functional text never goes under 11 px.** Links, buttons, menu rows, labels, table cells,
  timecodes and metadata are functional. Being on the scale does not excuse an 8 or 10 px step:
  adding a small step to the tokens launders the token, not the legibility. Only non-interactive
  legal small print may drop to 10.
- **Body text on a dense tool is 13 to 14 px;** running prose (help, long descriptions, messages
  people read in full) is 14 to 16. On the web the ordinary body floor for reading is 16 px.
- **An input's text on a phone is at least 16 px,** or iOS Safari zooms the page when it is
  focused.
- **A fixed scale, not a fluid one.** `clamp()` and viewport units belong on pages, not in panels.
  Responsiveness on a working screen is structural (`design/craft/layout.md`).
- **Respect zoom and the person's settings.** Browser zoom, the operating system's text size,
  Dynamic Type and sp scaling stay in force; nothing locks them.

## Weights

- **Two weights** do most of the work: regular and semibold (or medium where semibold is too
  heavy at small sizes). A third only for one figure role.
- **Weight separates neighbours of the same size.** A label and its value at the same size need a
  weight or tone step, or they read as one string.
- **Light text on a dark ground** needs compensation on three axes: slightly more line height, a
  little more tracking, and one step more weight when the face needs it. Check every role in the
  night theme.
- **Never bold a whole paragraph** to mark it important; use position and a short lead.

## Numerals and figures

- **Tabular figures wherever numbers line up or change:** table columns, inspectors, timers,
  counters, live readouts, prices, coordinates. Proportional figures in a counting number make it
  shift width every tick. In CSS, `font-variant-numeric: tabular-nums`.
- **Lining figures** in UI; old-style figures belong in prose only.
- **A slashed or dotted zero** in identifiers where O and 0 can be confused (`slashed-zero`), and a
  face where 1, l and I differ.
- **Fixed decimals in a column.** Every value in a column shows the same number of places, so the
  digits line up by place. Do not show more places than the measurement supports.
- **Units beside the figure,** smaller and muted, separated by a space (a narrow no-break space in
  typeset text): "12.5 kN", "82 %". In a table, the unit goes in the header once, not on every row
  (`design/craft/words.md`).
- **Signs and deltas** use a true minus sign (U+2212) so a negative number is as wide as a
  positive one, and a plus sign on a positive change.
- **Large numbers** group thousands per the locale (`Intl.NumberFormat`), and abbreviate (12.4 k,
  3.1 M) only where the exact value is a hover away.

## Truncation and wrapping

Truncation is designed, never left to the neighbour that happens to overlap.

- **One line and an ellipsis** for names in a list, a tab or a table cell, with the whole text in a
  tooltip or on focus. The ellipsis is drawn by `text-overflow: ellipsis` on an element that has a
  width and `overflow: hidden`.
- **Middle truncation for paths, filenames and identifiers,** where the end carries the meaning:
  `/projects/…/final-v3.step`, `a1b2…9f0e`. The extension stays visible.
- **A clamp of two or three lines** for descriptions in cards and rows, with a way to read the rest.
- **Wrap, do not truncate,** for messages, errors and anything a person must read whole.
- **Never clip mid-glyph** and never let text run under a neighbouring control. In a flex or grid
  layout a child that holds text needs `min-width: 0`, or it pushes its container wider instead of
  truncating.
- **Long words** in user content (URLs, IDs) break with `overflow-wrap: anywhere` where wrapping is
  allowed.
- **Budget for translation.** German runs about 30 % longer than English; a label that fits with
  no room to spare in English will truncate.

## Measure in panels

- **Running text is 45 to 75 characters wide,** even in a wide panel. A help paragraph that runs the
  width of a 1400 px window is unreadable; give the text column a maximum width in `ch`.
- **Line height follows the measure:** wider lines need more leading. About 1.4 to 1.5 for body in
  a panel, 1.2 to 1.3 for one-line controls and titles. Under 1.3 on multi-line text is too tight.
- **Data and compact UI run denser.** A table at 120 characters and more is fine; prose is not.
- **Paragraph rhythm:** space between paragraphs or a first-line indent, not both.

## Line breaks

- Set `text-wrap: balance` on titles and short centred blocks, and `text-wrap: pretty` on running
  text. Both are progressive: a browser that ignores them keeps its default wrap.
- `pretty` pulls a word down beside a lone last word. It does not fill the last line; a two-word
  tail is fine.
- In a column too narrow for either to help, edit the words or widen the column.
- Break a title by hand only between phrases, and check the break at every width it renders at. A
  hard break that lands mid-line in a narrow panel is worse than the default wrap.
- A title is never more than two lines in a panel head; shorten the words.

## Optical alignment

- To centre a label's capitals in a button, put `text-box: trim-both cap alphabetic` on the label
  element, not on the flex container. On an `inline-flex` button the text is an anonymous flex
  item and the trim never reaches it; wrap the label in a span with `display: block` and trim that.
- For a trimmed label's fallback face, set `size-adjust` in the fallback `@font-face` to the web
  face's cap height over the fallback's, both per em. `ascent-override`, `descent-override` and
  `line-gap-override` change only what the trim removes.
- Judge the rendered control: centred capitals are not a centred word. Most of a mixed-case label
  sits in the x-height, whose centre is below the cap centre, so a trimmed label can still look low.
  Check real labels at every size the control ships.

## Delivery

- Load only the faces and weights used. A variable face replaces several static files.
- Give a metric-compatible fallback so the swap does not reflow the layout, and never block text
  from painting while a face loads (`font-display: swap` or `optional`).
- A desktop shell bundles its faces with the app; it never fetches them at run time.
- System faces are a valid choice for a tool.

## Do not

- Make type decorative at the cost of comprehension.
- Add a second family without a role only it can perform (mono for identifiers is such a role).
- Use monospace as a "technical" costume for labels or headings.
- Track body text wider than 0.05 em, or set long passages in capitals.
- Pull tracking tighter than -0.02 em on UI sizes.
- Justify text in a panel.

## Verify

- Title, label, body, figure and metadata roles are recognisable without reading the words.
- Figures stay put as they update; columns line up by place.
- Long text stays comfortable at every width and in the longest language.
- Every truncation shows its whole text somewhere.
- Loading causes no reflow or invisible text.
- Zoom to 200 %, the system text size, focus, contrast and narrow windows stay usable.
- The final scan has no unexplained finding.

Answer each with a picture or a computed value, then scan again. When the hierarchy holds, finish
with `design/review/polish.md`.

Source: adapted from impeccable reference/typeset.md, with parts of reference/operate.md, reference/harden.md and reference/craft-floor.md, Apache-2.0; changed for jstack.

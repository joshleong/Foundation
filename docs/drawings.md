# Drawings

A drawing is a card whose shapes stay apart: a logo's mark, its words, the picture behind them. It stands on the grid
with no bar and no ground, as a picture does. A double press opens it over the grid.

## The shape of one

The card (`panel: "vector"`) holds its sheet, `art { w, h }`. Its shapes are in the board's root map `vectors`, by card,
one entry per shape, so two people on two shapes never overwrite each other; on one shape the last write stays. The
schema is `packages/protocol/src/vectors.ts` and outlines are `svgpath.ts`.

- A shape is a `path`, `rect`, `ellipse`, `text`, `image`, `group` or `frame`. `in` names what holds it, `at` orders it,
  `x y w h` and the turn `m` are in its holder's space.
- It has fills (a colour, a gradient, a picture of this grid), a line, an opacity, a mix, a shadow or blur, and may be a
  `mask` for what is over it, hidden or locked.
- `vectorNodeFrom` rebuilds every shape from the fields it knows. A malformed shape is not there; it never costs the drawing.
- Words have a font, size, weight and so on, and `runs` for stretches that differ (font, weight, italic, underline, strike,
  size, colour). `wrap` breaks them at the box's width, `fixed` keeps its height too, neither lets the box grow with them.
  `breaks` is where the program they came from broke the lines; a paragraph that is typed in is broken again.
- At most 4,000 shapes, and 4 million characters, in one drawing.

## Making and changing one

- **Add**: a section's menu, or the command bar. A dropped `.svg` becomes a drawing (the file is kept as well), and a
  picture that is an SVG has *Edit as a drawing* in its menu.
- **Editor** (`apps/client/src/vector/VectorEditor.tsx`): V select, P pen, R rectangle, O ellipse, L line, T words,
  F frame, I picture. A double press goes into a group, then to a shape's points or words. Ctrl holds off the snapping,
  Shift keeps a line straight. Ctrl+G groups, Ctrl+D copies, `[` and `]` order, Ctrl+Z takes back.
- **Words** (`Typing.tsx`, `text.ts`): a double press puts the caret where it was pressed and moves nothing. With some
  letters picked, the panel changes those alone. Ctrl+B, Ctrl+I and Ctrl+U work; Esc or a press elsewhere finishes.
- **Panel** (`Inspector.tsx`, on the controls in `controls.tsx`): every control calls `onSet(value, live)`. While it is held
  the drawing shows the change and nothing is written; on release it is written once, so one undo takes it back.
  With nothing picked it has the sheet's size, and every colour and font in the drawing to change everywhere at once.
- **Fonts** (`fonts.ts`): the list shows what this computer has. A font it lacks is named, with a press to replace it.
- **Out**: Save as SVG.
- **Agents**: `add_drawing`, `read_drawing`, `edit_drawing` (taking shapes away needs `confirm`). Pictures must be files
  of this grid.

## Figma files

`node scripts/figma.mjs <file.fig> --out <a folder outside the repository>` reads a file saved from Figma, on this
computer, with no account. A Figma section, or a page, becomes a section; a frame becomes a drawing; a FigJam table a
table; lone words a text. It writes `<name>.grid.json` and its pictures, in parts when a file is larger than a server
takes at once, and says what it could not draw. `--dry` writes nothing. A picture over 4 MiB is made smaller for the
grid; the `.fig` keeps the original.

`node scripts/grid.mjs open <server> <file>` then opens one as a NEW grid (docs/grids/). It never writes into a grid
that is there. What a `.fig` holds is the company's: keep the output out of this public repository.

## Long tables

A table can show its first rows and a foot, *Show all 48 rows*. `showRows` is how many, `allRows` that it is open.
Pressed by someone who can write, it opens for everyone; by a viewer, for them alone. An agent's or an imported table
past 20 rows starts at 12. Formulas, charts and wires read every row either way.

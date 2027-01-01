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
- A group a plugin made carries `made`: which one, and how its dials stood ([plugins.md](plugins.md)). The sheet may be in
  millimetres (`art.mm`), and may stand on a bag or a bottle (`art.on`), which the card can show on the grid.

## Making and changing one

- **Add**: a section's menu, or the command bar. A dropped `.svg` becomes a drawing (the file is kept as well), and a
  picture that is an SVG has *Edit as a drawing* in its menu.
- **Editor** (`apps/client/src/vector/VectorEditor.tsx`): V select, A points, P pen, Shift+C curvature, N pencil,
  C scissors, R rectangle, O ellipse, L line, T words, F frame, I picture. A double press goes into a group, then to a
  shape's points or words. Ctrl holds off the snapping, Shift keeps to 45°, Space and a drag moves the sheet. Ctrl+G
  groups, Ctrl+D copies, `[` and `]` order, Ctrl+Z takes back, Ctrl+Shift+Y shows every shape by its line alone. A right
  press has the rest.
- **The pen** (`pen.tsx`, `penLine.ts`): the line to the pointer is the curve it will be. A drag pulls handles, Alt breaks
  one off, Space moves the point being placed, Backspace takes the last one back. On a picked path it adds a point on the
  line and removes one it is pressed on, Alt turns one; on an open end it carries the path on, and joins it to another's.
- **Points** (A; `points.ts`, `pointsOver.tsx`): across every picked path. A drag goes round them, on a line bends it, on a
  handle turns it (Alt breaks it). The bar over the sheet and the keys 1 to 7: corner, smooth, symmetric, round, cut,
  reverse, close or open; Ctrl+J joins two ends, Ctrl+Alt+J brings points together.
- **Shapes joined** (`tools.ts`): unite, minus front, intersect, exclude, divide, offset, a line to its outline, simplify,
  words to outlines; in the bar and the right-click menu, which also reflects, spreads and copies round. The outlines are
  joined in the drawing engine (`crates/foundation-vector`) and stay curves.
- What an edit does to points is pure, in `path.ts` and `edit.ts`, and tested there.
- **Words** (`Typing.tsx`, `text.ts`): a double press puts the caret where it was pressed and moves nothing. With some
  letters picked, the panel changes those alone. Ctrl+B, Ctrl+I and Ctrl+U work; Esc or a press elsewhere finishes.
- **The side panel**: *Shape* is what is picked, *Plugins* the ones added and the dials of what they made, *Files* what the
  drawing goes out as.
- ***Shape*** (`Inspector.tsx`, on the controls in `controls.tsx`): every control calls `onSet(value, live)`. While it is held
  the drawing shows the change and nothing is written; on release it is written once, so one undo takes it back.
  With nothing picked it has the sheet's size, and every colour and font in the drawing to change everywhere at once.
- **Fonts** (`fonts.ts`): the list shows what this computer has. A font it lacks is named, with a press to replace it.
- **Cut, copy and paste** (Ctrl+X, C, V): shapes go to the clipboard as SVG, so they paste into another drawing, another
  program, or onto the grid as a drawing. A drawing or a picture copied on the grid, and an SVG from another program, paste
  into the sheet as shapes.
- **Out** (*Files*): a PNG (flat, or as it stands on its bag), SVG with words as words or as outlines, a laser's SVG or
  DXF, a picture card on the grid, a file to a conversation, and a draft email (.eml) for your own mail program. Each
  starts from a press and none leaves Foundation by itself.
- **For a laser** (`vector/laser.ts`): everything is outlines in millimetres, one colour (SVG) or layer (DXF) a job, run
  engrave, score, cut. A fill is engraved, a line scored; only a shape set to *Laser: cut* is cut. White takes away what is
  under it. The file says nothing about power or speed, and nothing here starts a machine.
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

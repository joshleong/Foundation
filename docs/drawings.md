# Drawings

A drawing is a card whose shapes stay apart: a logo's mark, its words, the picture behind them. It stands on the grid
with no bar and no ground, as a picture does. A double press opens it over the grid.

## The shape of one

The card (`panel: "vector"`) holds its sheet, `art { w, h }`. Its shapes are in the board's root map `vectors`, by card,
one entry per shape, so two people on two shapes never overwrite each other; on one shape the last write stays. The
schema is `packages/protocol/src/vectors.ts` and outlines are `svgpath.ts`.

- A shape is a `path`, `rect`, `ellipse`, `text`, `image`, `group`, `frame` or `paint` (a layer, which holds `stroke`s). `in` names what holds it, `at` orders it,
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

## Layers

The list at the left is the drawing, the front first. A row is pulled to another place, or onto a group or a frame to go
in it; it stays where it is on the sheet. A double press (or F2) names it, a right press has the sheet's own menu, and the
eye and the lock are on each row. A picture and a layer of paint show what is on them. The + makes a paint layer.

## Paint

B is the brush and E the rubber (`apps/client/src/vector/paint/`). The first stroke makes a layer in front; after that
they go on the picked layer, or the one painted on last. Five brushes: ink, brush (hairs), marker (a flat tip), airbrush
and pencil, each with its own width and how much of it shows. A pen's pressure counts; a mouse's speed stands in for it.
`[` and `]` change the width, 1 to 0 how much shows, Shift goes straight from the last stroke, Alt takes a colour off the
sheet. *Paint on it*, on a picture, turns it into paint as it looks, so parts of it can be rubbed out.

- **A layer** is a `paint` node with a size of its own in pixels (`paint { w, h }`, 2,048 to 4,096 along its longer side),
  stretched to its box. **A stroke** is a `stroke` node in it: the brush, and where the hand went (`packages/protocol/src/paint.ts`).
  So a stroke is about a kilobyte on the grid, two people can paint on one layer, and an undo takes back one stroke.
- The pixels are made from the strokes on each device, the same each time (`brush.ts`). The card, a replay and every
  export draw them through `VectorFace`.
- At 240 strokes on a layer, the first 180 are kept as a picture, which the layer then starts from (`bake.ts`). It looks
  the same; those 180 can't be undone one by one any more.
- A press goes through a layer where it has no paint. A laser file leaves paint out.

## Asking for a change

The **AI** tab asks Google's image model, Nano Banana 3, about what is picked, or with nothing picked the whole sheet, as
it looks. What comes back is always a layer over it; what was there stays.

- **An area** (Q, by hand or as a box; Shift adds, Alt takes away): the model is given it as a mask, and its answer is cut
  to it again here with a soft edge. Outside the area not a pixel changes, whatever came back.
- **Find what is in it** names the things in the picture and outlines them. A press on one, in the list or on the sheet,
  is the area; *Take out* makes each a layer where it was.
- **In one press**: clear the area out of the picture, take the background away, split into 3 to 6 layers (the original is
  hidden, not removed), make it larger (4K). *Lift the area to a layer* is done here: nothing is sent or paid.
- Words with nothing on the sheet, or *Or make a new picture*, make one.
- A picture's card has *Paint on it* and *Change with AI…*, which open it as a drawing beside it.

**What it needs**: Gemini's key in Settings → Agents, with billing on. It is paid for, so it starts only from a person's
press, at the computer the server runs on, and there is no tool for an agent. Each button says Google's price first
(`packages/protocol/src/pictureai.ts`, read 2027-01-01: $0.0336 a 1K picture, $0.0504 2K, $0.113 4K); what is sent and
what the model thinks are a little more, by the token. The server is `apps/server/src/pictureai.ts`
(`GET` and `POST /api/boards/:id/pictures/ai`): one `request_id` is paid for once, Google is asked not to keep the ask
(`store: false`), and the audit says who asked for what, never the words or the picture. `FOUNDATION_PICTURE_MODEL` and
`FOUNDATION_PICTURE_LOOK_MODEL` name other models.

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

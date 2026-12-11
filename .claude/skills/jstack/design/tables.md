# Tables, sheets and what is picked

Read this before drawing or changing a table on a canvas, a table opened full size, or any surface
made of cells; and before drawing how anything is picked. The second half, "What is picked", holds
for every selection in the product, not only a cell's.

The owner, 2026-12-09, of the table: "The Table needs more love in terms of design … sort functions,
filter, conditional formatting, also the row on the left needs these features, and its own context
menu to insert and move rows, select multiple rows, select multiple columns and fully flesh out the
features of a spreadsheet in here. Selection of individual cells is also visually incorrect, the
selection is off center of the cell." Then, of the first build: "The selection of a row shouldn't be
rounded, and I still see the line artifacts around selecting the row, row header, and cell, please
remove those. Make sure the selectors are consistent when select a column select the column, and the
lines that outline that, when selecting a row select the row and just the lines that reflect that."
And of the open tab: "make it look like it's selecting and part of the grid that is being selected." (He replaced this on 2026-12-10: rule 6.)

## A table is a spreadsheet

A person who meets a grid of cells expects a spreadsheet. A table that offers less says so nowhere,
so it offers it: build the whole set, or the table reads as broken. When the work is "make this as
good as the real thing", list what the real thing does and build the list, not a sample of it.

**The list.** Most expected first; each is built, or named on screen and in the project's list of
known gaps (`project.md`) the same day.

- **Enter and edit in place.** Type to replace, Enter or a double click to edit, Esc to cancel the
  edit, Tab and Enter to move on after it. Paste a block from a spreadsheet app and copy one out
  to it, as rows and columns.
- **Move with the keyboard.** Arrows, Tab and Shift-Tab, Home and End, a modifier and an arrow to
  the edge of the data, Page Up and Down. Shift with any of them extends the pick.
- **Three things are picked: a cell, a row, a column,** and blocks of each (drag, Shift-click,
  Shift and arrows; the corner picks all). Copy, cut, paste, fill and Delete act on whatever is
  picked.
- **Each has its own menu, and a menu holds only its own thing.** A column's: its type (kinds two
  to a line, not a tall list), sort, filter, marks (conditional formatting), insert, move, clear,
  delete. A row's, on its number at the left: insert above and below, move, whether it is the
  header, clear, delete. A cell's: what can be put in it (a sum of what is above, a function, a
  reference to another cell or table, a date, a link, a picture).
- **Sort** by a column, up and down, keeping each row whole; a sort says it is on in the column's
  head and can be taken off.
- **A filter hides, never deletes,** and the bar says how many rows are hidden, with one press to
  show them.
- **Totals and functions.** Functions come from a known set with the same names a person already
  types (for example ported from formula.js, MIT, named in the commit and beside the code). Where
  something other than the person's own screen also reads the table (a server, an agent), it
  computes the same functions, so they read the same value; a check holds it.
- **References.** A cell can point at another cell, another table or a card. A card dropped onto a
  cell stays where it was; the cell gets a live reference to what the card says.
- **Shape.** Insert, move and delete rows and columns; resize a column by its edge and a row by its
  foot; resize the whole table on the canvas by its carrier (`cards.md`, The carrier).
- **The header.** Any row can be the header. It is told apart by weight, not a box: a 2 px rule
  along its top and bold words. The table's icons are a step darker than its dim text, so they
  read as tools.
- **Types and formats.** A column's type sets how its values are read and shown (number, date,
  money, a link, a picture, a person); numbers are tabular and right-aligned.
- **Marks.** Conditional formatting by a rule on a column, in the state colours, never the only
  signal.
- **Undo and redo** for every one of these.
- **Say what is not built.** A sort that leaves references behind, or a full-size view without the
  filters, goes in the project's list of known gaps and in the reply the same day.

## What is picked

1. **A pick outlines only itself.** A row lights its row and its number. A column lights its column
   and its letter. A cell lights its cell. Nothing else changes tone: a picked row does not light
   every column letter.
2. **One ring, drawn once, on the lines.** The ring is one shape laid over the grid lines, not a
   border each cell draws inside itself: two of a cell's four lines belong to its neighbours, so a
   ring drawn per cell sits a pixel off on two sides. Measure each edge against the grid line: half
   a pixel or less.
3. **The ring has the shape of the thing.** Cells are square, so the ring is square. A rounded ring
   on square cells leaves gaps at its corners where the grid lines show through. Round only what is
   itself round (a card, a pill), and do not carry a radius asked for on one thing to its neighbour.
4. **No second outline beside it.** While something is picked, the surface's own focus outline, the
   darker block of the cell that takes typing, and any hover box are not drawn. One even tint, one
   ring.
5. **Flush at the edge.** Where the ring meets the surface's own edge it has the same weight as
   everywhere else: not a pixel thinner, not doubled with the border.
6. **The same ring everywhere.** A picked note, table, container and cell wear the one
   selection: the faint selection tint and the 1 px ring, from the ring tokens and drawn by the one
   shared primitive (`language.md`, rule 3). Light, not heavy: the owner, 2026-12-09, "I don't like
   the thick stroke around selecting things, I think it should be much more nuanced and light."
   **The one you are on is not a pick.** A tab that is open, a page that is current: it opens into
   the surface it belongs to. No tint and no ring; the bar's hairline steps up its sides and stops
   under it, so nothing divides it from what it shows; only the area behind its title is blurred,
   as little as its words need (a thin blur token; the usual glass blur hides a grid's dots). The
   owner, 2026-12-10, correcting the rule of the day before: "it shouldn't be a blue overlay to see
   what is selected, the bottom stroke should open up into the grid, just the header area needs to
   blur the content underneath to maintain contrast on the tab header."
7. **Focus is not a second ring.** Keyboard focus has its own drawing (`language.md`, rule 3), and a
   picked thing that also has focus shows the pick alone.
8. **Other states are not picks, and each has its own one drawing.** A place a dragged thing
   would land, a cell being edited, keyboard focus and an agent's presence are different states.
   Each is drawn one way everywhere and never with the pick's ring, and none of them is stacked
   on a pick: while one shows, the pick's ring yields or stays, by a rule the design document
   states once.
9. **Chosen is a fill.** An option chosen in a control (a segment, a chip group, a row in a picker)
   is a full fill, not the ring and never a side line. The ring is for a thing picked on a surface
   to be acted on.
10. **Find the rule that is drawing it.** When a look does not change, a later rule is winning.
   Read the computed style on the real element before writing a third rule over the first two
   (`css-traps.md`).

## Looking at one

Take close-ups at 2× of every kind of pick (a cell, a block, a row, a column, all, each at the
table's first and last row and column) in every theme before saying it is done. Line artifacts
are one pixel wide and do not show at 100 %. Then pick one of every other kind of thing in the
product and compare the rings. A browser check should assert the rules (a row lights no column
letter, a column no row number, the ring is square and within half a pixel of the lines, the
ring's weight is the ring token's on every kind of thing), so the next change cannot bring them
back. Read the project's check before trusting it: where it does not measure one of these, add
that assertion in the same change (never by editing an existing one). Then do the
whole job: enter a list, sort it, filter it, total it, point one cell at another table, with the
pointer and with the keyboard (`critique.md`, Do the whole job on it).

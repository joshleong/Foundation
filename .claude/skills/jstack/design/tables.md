# Tables, sheets and what is picked

For a table on the grid, a table opened full size, and any surface made of cells. The second half,
"What is picked", holds for every selection in the product, not only a cell's.

The owner, 2026-12-09, of the table: "The Table needs more love in terms of design … sort functions,
filter, conditional formatting, also the row on the left needs these features, and its own context
menu to insert and move rows, select multiple rows, select multiple columns and fully flesh out the
features of a spreadsheet in here. Selection of individual cells is also visually incorrect, the
selection is off center of the cell." Then, of the first build: "The selection of a row shouldn't be
rounded, and I still see the line artifacts around selecting the row, row header, and cell, please
remove those. Make sure the selectors are consistent when select a column select the column, and the
lines that outline that, when selecting a row select the row and just the lines that reflect that."
And of the open tab: "make it look like it's selecting and part of the grid that is being selected."

## A table is a spreadsheet

A person who meets a grid of cells expects a spreadsheet. A table that offers less says so nowhere,
so it offers it: build the whole set, or the table reads as broken.

- **Three things are picked: a cell, a row, a column,** and blocks of each (drag, Shift-click,
  Shift and arrows; the corner picks all). Copy, cut, paste, fill and Delete act on whatever is
  picked.
- **Each has its own menu, and a menu holds only its own thing.** A column's: its type (kinds two
  to a line, not a tall list), sort, filter, marks (conditional formatting), insert, move, clear,
  delete. A row's, on its number at the left: insert above and below, move, whether it is the
  header, clear, delete. A cell's: what can be put in it (a sum of what is above, a function, a
  reference to another cell or table, a date, a link, a picture).
- **A filter hides, never deletes,** and the bar says how many rows are hidden, with one press to
  show them.
- **The header is told apart by weight, not a box:** a 2 px rule along its top and bold words. The
  table's icons are a step darker than its dim text, so they read as tools.
- **A card can be dropped onto a cell.** The card stays where it was; the cell gets a live
  reference to what the card says.
- **Functions come from a known set** with the same names a person already types (here ported from
  formula.js, MIT, named in the commit and beside the code). The server computes the same
  functions, so an agent and a person read the same value.
- **Say what is not built.** A sort that leaves references behind, or a full-size view without the
  filters, goes in SPEC §7 and in the reply the same day.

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
6. **The same ring everywhere.** A picked note, table, section, cell and the open tab wear the one
   selection: the faint selection tint and a 1 px ring (`--select`, `--select-soft`). A thing that
   is "the one you are on" (the open tab) is drawn as picked, part of the surface it belongs to: no
   fill of its own, what is under it showing through, blurred only as much as its words need
   (here 1.5 px, `--glass-blur-thin`; the usual glass blur hid the grid's dots).
7. **Find the rule that is drawing it.** When a look does not change, a later rule is winning.
   Read the computed style on the real element before writing a third rule over the first two.

## Looking at one

Take close-ups at 2× of every kind of pick (a cell, a block, a row, a column, all, each at the
table's first and last row and column) in day and night before saying it is done. Line artifacts
are one pixel wide and do not show at 100 %. The spec asserts the rules (a row lights no column
letter, a column no row number, the ring is square and within half a pixel of the lines), so the
next change cannot bring them back.

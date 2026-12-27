# Formulas read money, and a table takes every cell it reaches (2026-12-26)

Made-up numbers on a scratch server. Each picture is the same section of one grid, before (above) and after (below).

- `money-*`: `=SUM` over `$4,200`, `$6,900` and `$1,100` was 0, and a total that multiplied `$125` was `#VALUE`. They are
  12,200 and 19,650, and the chart's Total bar is drawn. The server's `read_card` gives an agent the same numbers.
- `quality-*`: the table lay about 12 px under the chart beside it. The chart now stands one cell further right.

On the seven kept grids (`docs/grids/`), laid out by the app's own store, tables lay over a neighbour in 33 pairs, up to
30 px deep; now in none. With every card treated as put by hand where it stood, a card a table reaches steps one cell to
the right where its row has room (20 cards) and otherwise goes down (24).

Tests: `apps/client/test/formula.test.ts`, `cell-grid.test.ts`, `section-modes.test.ts`, and `flowform-tables.test.ts` for
the Beta line, which is as it was.

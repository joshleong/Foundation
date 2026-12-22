# A new grid, reached from another one (2026-12-21)

Found by using the app: a new grid from the side menu's plus, a table on it, rows typed into the table.

| What happened | Cause | Now |
|---|---|---|
| A new grid opened with the columns and rows of the grid open before it, so its one section was small and far away. A reload showed it at its own size. | `pullGrid` (`sync/board.ts`) kept the store's tracks when the document held none | A document with no tracks has the standard ones (`readTracks`) |
| A grid the server holds as empty was filled with every section and card of the grid open before it, and that was saved | An empty grid is seeded from the store, which still held the last grid | It is seeded with one blank section (`blankStore`) |
| A table in a section narrower than itself lost its last columns and rows at the section's edge | Since 2026-12-14 a table is drawn at the size of its cells, but its section still gave it a box cut to the section's cells (`gridBox`) | The section fits the table's real size and draws smaller |
| Enter after a row typed with Tab went down from the last column | No memory of where the row began | It goes under the cell the row began in; Shift+Enter goes up and Shift+Tab back, on the card as in the sheet (`lib/tabRun.ts`) |
| `=SUMPRODUCT((A2:A4="Open")*(B2:B4))` gave #VALUE | Arithmetic took single values only | Inside a function it goes cell by cell (`blockOf` in `evaluate.ts`) |
| ⌘V on a section did nothing after a press in a table's cell | The browser aims a paste at the text last selected, though the keys had moved on | The paste goes to whatever has the keys (`aimOf` in `lib/cardClipboard.ts`) |

`table-day.png` and `table-night.png`: a 570 × 450 section holding a new table, its rows typed with
the keyboard, the SUMPRODUCT in A5 giving 10.

The section test and the first two rows were seen failing before their fixes (the test with the fix
taken out; the grids in the browser). `npm run e2e -w @foundation/client -- new-grid` holds the first five, `table-merge` the last.

## Reduced motion

Chromium with `prefers-reduced-motion: reduce`, the design page left alone for three seconds
(`e2e/reduced-motion.spec.ts`), on a busy machine:

| | Loops on the grid | Loops on the design page | Style recalculations | Main thread busy |
|---|---|---|---|---|
| Before | 2 | 28 | 184 | 1,143 ms |
| After | 0 | 0 | 2 | 456 ms |

One run of each. The counts do not depend on load; the busy times do.

## A section added to a grid

It used to come up as a blank screen: the middle of an empty section, with its name off the top. That framing was for
the "Bring work here" card, which since 4 December shows only in the top-left section unless Settings asks for it in every
one. A blank section without the card is now framed from its corner, where its name and tools are
(`new-section-chromium.png`, `new-section-webkit.png`). `new-grid.spec.ts` adds one in Chromium and WebKit and looks for
its name on the screen; both fail with the earlier framing.

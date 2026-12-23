# The bars on a card, landing on the dots, Huddles in All Grids (2026-12-22)

Taken by `apps/client/e2e/card-bars.spec.ts` in Chromium at 2×, by day and by night, on a server and data of its own.

| Picture | What it shows |
|---|---|
| `note-*`, `table-*`, `cad-*` | A selected card. Its tools reach a little past the bottom right corner, full screen (a table's sheet) is last past a line, and the formatting row or the model's tools are out. |
| `threads-*` | A note in the hand. Threads run between the paper's own dots inside the landing and three dots past it. |
| `far-*` | A grid drawn small. Section and card names have room round them. |
| `huddles-day` | The menu of the person in the call: the Huddle card on the grid they have open. |
| `huddles-night` | The menu of someone on another grid: the same call, by its grid's name, with who is in it. |

The spec also checks that each tray folds and opens, that every button in the pill takes its press, that the pill's entrance is gone under reduced motion, that the threads leave with the card, and that pressing a live Huddle goes to it without joining.

# A grid in a window to stream

Taken on 2026-12-25 in Chromium, against a throwaway Foundation server with invented people and grids. The day
and night runs both passed. What it is and the rules it keeps: [docs/screens.md](../../screens.md#a-window-to-stream).

| What | Day | Night |
| --- | --- | --- |
| A grid's right-click menu, Show it on a display | [Day](menu-day.png) | [Night](menu-night.png) |
| Marked as streaming: beside the name in the side menu and on the tab | [Day](active-day.png) | [Night](active-night.png) |
| Another grid open here, the window still listed under Screens | [Day](background-day.png) | [Night](background-night.png) |
| Design page: the pill, Ready and Streaming | [Day](floor-day.png) | [Night](floor-night.png) |
| Design page: the Screens pane at 260 px with three windows | [Day](screens-day.png) | [Night](screens-night.png) |
| Design page: what the window draws | [Day](sample-light.png) | [Night](sample-dark.png) |
| The window itself, on a test grid | [Day](live-fixture-light.png) | [Night](live-fixture-dark.png) |

In the last row the third card arrived over the socket while the other window showed a different grid. The second
card points at another grid's file and at a picture on another host: both show as their names, and neither was
fetched. A note had been left on a card, and it isn't drawn.

## What was checked

- `apps/client/e2e/board-output.spec.ts`: one empty state vector sent and no writes; a changed hash leaves the same
  grid up; signing out blanks it, and an unsigned visitor sees no grid and no sign-in form; pictures and muted
  clips play; after a simulated server restart it blanks, then comes back in the same view with new file links.
- `apps/client/e2e/grid-output.spec.ts`: opened from the menu for a grid that isn't open here, marked, switched
  away from, viewed, unmarked and closed from the Screens pane; and a paired screen asked for from the same menu is
  offered that grid.

## What was not

No physical display. Nothing was shared into a casting app, a TV, the Vibe Board or a call, so latency, frame
rate and the receiver's connection are unmeasured. The desktop app was not run: its navigation rule has a unit test.

## Repeat

```sh
FOUNDATION_OPERATOR_SHOTS=<folder> FOUNDATION_OUTPUT_SHOTS=<folder> npm run e2e -w @foundation/client -- grid-output board-output
```

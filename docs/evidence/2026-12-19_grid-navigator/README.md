# Grid navigation and corner tools

## Material library

The same sample board in day and night mode. The list button shows the two items in Workshop. The chevron reveals Colour studies. Both controls keep their place when the name is selected.

| Day | Night |
| --- | --- |
| ![The grid tree by day](light-tree.png) | ![The grid tree by night](dark-tree.png) |
| ![The Workshop search results by day](light-find.png) | ![The Workshop search results by night](dark-find.png) |

## Formatting beside a selected note

![One row of tools alongside the note pill by day](light-tools.png)

![One row of tools alongside the note pill by night](dark-tools.png)

## What to check

- In All Grids, select a parent to reveal its child grids. Its list button independently opens notes and tables by section. Drag a section, switch sorting, and confirm the saved order survives a reload.
- Find a grid, note or table by name, then try a section containing both notes and tables. Check the displayed paths. Use the arrow keys and Enter to open one. Escape clears an unfinished search.
- Pan a selected note below the bottom bar and across the right edge. More and the formatting controls should stay clickable. Check the header with and without the note background.
- Extend a range backwards in a table. Expand it, apply formatting and press Escape twice. The active end, range and return focus matter.

## Verification

The Windows development build was exercised in Chromium in both themes. Checks included sorting, dragging, the narrow panel, corner controls, formatting, CAD, panning, sheet selection, and returning from a full-size note. A separate four-section event board with nine cards was saved and reopened. Changing attendance updated the sample budget.

The [Windows release job](https://github.com/joshleong/Foundation/actions/runs/50548216725/job/155971161423) passed the full workspace test command and type checking. It completed the server tests that stalled on a local fixture. The [Chromium checks](https://github.com/joshleong/Foundation/actions/runs/50548341157) passed all 21 cases on the app code at [7b3e603](https://github.com/joshleong/Foundation/commit/7b3e603a746c14222d35f14bd838bdf283fc6b9b). Both [screenshot checks](https://github.com/joshleong/Foundation/actions/runs/50549371069) passed on the same material library.

Browser coverage lives in `apps/client/e2e` in grid-navigator, menu-arrange, panel-dock, way-back and corner-tools. The static examples are on `#/design/floor`.

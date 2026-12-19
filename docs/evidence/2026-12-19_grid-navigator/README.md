# Grid navigation and corner tools

## What to check

- In All Grids, select a parent to reveal its child grids. Its list button independently opens notes and tables by section. Drag a section, switch sorting, and confirm the saved order survives a reload.
- Find a grid, note or table by name, then try a section containing both notes and tables. Check the displayed paths. Use the arrow keys and Enter to open one. Escape clears an unfinished search.
- Pan a selected note below the bottom bar and across the right edge. More and the formatting controls should stay clickable. Check the header with and without the note background.
- Extend a range backwards in a table. Expand it, apply formatting and press Escape twice. The active end, range and return focus matter.

## Verification

The Windows development build was exercised in Chromium in both themes. Checks included sorting, dragging, the narrow panel, corner controls, formatting, CAD, panning, sheet selection, and returning from a full-size note. A separate four-section event board with nine cards was saved and reopened. Changing attendance updated the sample budget.

Workspace type checking, client tests and targeted server tests ran locally. Windows could not terminate a server test fixture in the local environment. The desktop release workflow runs the automated test suite before publishing. The workstation disconnected during the last browser rerun, so the reconstructed navigation changes still need a fresh browser run.

Browser coverage lives in `apps/client/e2e` in grid-navigator, menu-arrange, panel-dock, way-back and corner-tools. The static examples are on `#/design/floor`.

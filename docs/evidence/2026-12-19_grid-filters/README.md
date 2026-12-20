# Grid filters and layers

## Checks

- The previous [21-case Chromium run](https://github.com/joshleong/Foundation/actions/runs/50548341157) covered the seven desktop panel and docking cases, day and night corner tools, and the absence of card movement on hover. Both panel-glass checks also passed in local Chromium.
- Eight design and layer checks passed locally. The migration replaced 56 raw CSS declarations. The test limits the remaining raw values to 211 in CSS and four in scripts.
- Ten in-memory checks of the matching logic covered names, parent and section paths, access through the listed grids, type counts, empty results, selection bounds and opening each type. These checks exercised the matching code with stand-in callbacks.

## Browser verification still due

The new tests in `apps/client/e2e` include navigator-geometry, grid-list-refresh, grid-search and sidemenu-hover. Exercise them with grid-navigator, panel-glass, panel-dock and menu-arrange. A local interruption and unavailable GitHub runners prevented confirmation of the new browser cases at commit time.

The navigation samples in the Floor chapter and the live panel should keep visible controls within bounds and clickable at 260, 400 and 560 CSS pixels at 100% and 125%. These are test widths. The normal panel resize range is unchanged. Confirm that both themes show the same selected result and that Escape restores the query, then the tree.

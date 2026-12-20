# Controls and simulated cycles

The 260 px FactoryForm card used to clip its link and repeat its live status. The same specimen now keeps the link, source and cycle visible. These pictures use demonstration data.

| 260 px | Before | After | On the grid |
| --- | --- | --- | --- |
| Day | [Design](before-light-260.png) | [Design](design-light-260.png) | [Full size](grid-light-260.png) · [Half size](grid-light-260-half.png) |
| Night | [Design](before-dark-260.png) | [Design](design-dark-260.png) | [Full size](grid-dark-260.png) · [Half size](grid-dark-260-half.png) |

| Other checks | Day | Night |
| --- | --- | --- |
| 400 px | [Design](design-light-400.png) · [Grid](grid-light-400.png) · [Half](grid-light-400-half.png) | [Design](design-dark-400.png) · [Grid](grid-dark-400.png) · [Half](grid-dark-400-half.png) |
| 560 px | [Design](design-light-560.png) · [Grid](grid-light-560.png) · [Half](grid-light-560-half.png) | [Design](design-dark-560.png) · [Grid](grid-dark-560.png) · [Half](grid-dark-560-half.png) |
| Missing duration | [Elapsed time only](unknown-light.png) | [Elapsed time only](unknown-dark.png) |
| Named layers | [Design](layers-light.png) | [Design](layers-dark.png) |
| Navigator | [Filtered tables](../2026-12-19_grid-filters/light-filters.png) | [Filtered tables](../2026-12-19_grid-filters/dark-filters.png) |

## Results on 2026-12-19

| Measurement | Before | After | How to check |
| --- | ---: | ---: | --- |
| Clipped links at 260 and 400 px in two themes | 4 of 4 | 0 of 4 | Design close-ups and geometry.spec.ts |
| Initial connector reads for two visible cards | 2 | 1 | geometry.spec.ts on a seeded grid |
| Literal layer declarations in CSS and scripts | 215 | 1 | layers.test.ts |
| Items visible immediately after adding a note and two tables | 2 of 3 | 3 of 3 | navigator-geometry.spec.ts and notepages.test.ts |
| T3 host and thread failures with a delayed command write | 4 in the six-case reproduction | 0 across 32 cases | t3host-v2, t3host and t3threads |

The remaining gaps are coverage of the other Design chapters, camera framing on a dense grid and comparison with observed cycles. The last of these is tracked in [#412](https://github.com/joshleong/Foundation/issues/412).

## What changed

- **Layout.** At 260 and 400 px the link extended below the sample in both themes. All four now fit. The Design close-ups use a 2× display. The grid captures show keyboard focus. The link also passes a trial pointer press at each size and scale.
- **Requests.** Two visible FactoryForm cards made two initial requests before the change. They now make one per window. Two simulated connector events trigger two further reads in total. Both cards leave Live on the failed read and recover together on the next. The last viewer leaving cancels the timer and outstanding read.
- **Timing.** The connector test covers missing and invalid values, zero, fractional seconds, a streamed change and an overrun. The bar stops at 42 seconds while its accessible label still says “45.0 s of 42.0 s”. Unknown duration has no bar. An older server that already supplied a zero for missing elapsed time cannot be disambiguated.
- **Hit testing.** The checker includes visible buttons, links, form fields and common interactive roles. It checks the window, panel, clipping ancestors and the element at each centre. The scrolling navigator list uses the visible part of each row. A negative fixture catches a clipped edge, an obstruction and an offscreen control. Rotating only the arrow removes a 1.25 px spill at 125% zoom. Keeping a connector’s full hit area on the button prevents its raised wire from cancelling hover on the outer edge.
- **Layers.** The raw CSS count fell from 211 to zero. The script count fell from four to one, in the vendored sign-in canvas. The 91 named layers are defined once, used and checked for ordering within related groups.
- **Indexing.** A fresh grid could list two tables and omit its one note until the next refresh. The notes endpoint now reads pending changes for permitted grids before the delayed index runs. Tests compare both reads, including private pages and removal of the last note.
- **Test reliability.** A delayed write exposed a partial command being consumed by the T3 stand-in. Publishing a complete file by rename passed all 32 host and thread tests with the write delay injected. No agent runtime or external machine ran.

## Browser results

The normal production build passed. The full check passed with 2,098 tests passing, 10 skipped and a clean security scan under the existing allowlist. A browser shutdown timeout occurred in an earlier full run and again in isolation. It passed unchanged in the final full run.

The production build with test hooks passed 26 Chromium cases across two runs. The first covered the seven flow cases, including a second press on a live wire after a delivery. The final 19 covered channels, the geometry fixture, the design controls, the twin grid, both navigator suites, cross-client imports, grid title search and side menu hover. The seeded grid included 55 to 57 visible controls at each width and scale.

## Frame measurements

The [first run](frames-first.json) used headed Chrome at 1440 × 900 with a 2× display, 180 notes and 20 embedded pages. The frame budget is 20.83 ms at the 95th percentile with at most 5% over. Initial board loading is recorded separately. The sign-in animation ran at 59.9 to 60.1 fps during rest and interaction.

| Grid action | 95th percentile | Over budget |
| --- | ---: | ---: |
| Rest | 18.5 ms | 0% |
| Pan | 18.5 ms | 0% |
| Pinch | 18.5 ms | 0.2% |
| Drag | 18.5 ms | 0.7% |
| Pan with live frames | 18.5 ms | 0% |
| Open and close panes | 18.5 ms | 0% |
| Frame the selection | 33.3 ms | 8.4% |

Framing failed both limits. A [second run](frames.json) after the other checks finished again measured 33.3 ms at the 95th percentile for framing, with 7.1% over budget. Every other timed interaction passed on both runs. The repeat points to framing as the next camera interaction to profile under #409. On the first run the longest frames during pinch and drag were 149.1 and 133.2 ms. These are whole-app measurements on a shared Mac. They cannot isolate the effect of a CSS change or measure a speedup over a different machine.

## Reproduce

From the repository root, use a fresh development board and the scripted test fixtures. The browser suite starts its own isolated server.

```sh
npm run check
npm run build
npm run plan:check
E2E_BUILD=1 npm run e2e -w @foundation/client -- '(^|/)geometry.spec.ts' navigator-geometry.spec.ts '(^|/)channels.spec.ts' '(^|/)flows.spec.ts' grid-navigator.spec.ts grid-list-refresh.spec.ts grid-search.spec.ts sidemenu-hover.spec.ts
E2E_BUILD=1 PERF_GPU=1 PERF_CHANNEL=chrome npm run e2e -w @foundation/client -- '(^|/)frames.spec.ts'
```

The browser checks cover selected Controls, Layers, Floor and FactoryForm examples and seeded boards. Other Design chapters, the packaged desktop shell and comparisons with real machine measurements remain open.

# Card controls and section headers

The frame keeps one 36 px row at the top and another 40 px at the foot of a file. Those rows take space from the preview at rest. A pointer reveals the controls in 280 ms. On exit they wait 140 ms and fade away. Reduced motion removes the delay and fade.

## Live Grid

These are synthetic STEP files on a local Grid. Read across each row to compare the same card at rest and under the pointer.

| Theme | Rest | Hover | Half zoom |
| --- | --- | --- | --- |
| Day | ![Day at rest](live-rest-560-day.png) | ![Day hover](live-hover-560-day.png) | ![Day at half zoom](live-half-560-day.png) |
| Night | ![Night at rest](live-rest-560-night.png) | ![Night hover](live-hover-560-night.png) | ![Night at half zoom](live-half-560-night.png) |

A browser at 2× pixel density measured each frame at 100% and 50% camera zoom. The Grid snapped the requested widths to cells. Frame heights include two 1 px borders. Body and viewer heights are CSS pixels inside those borders. The hit check used the centre of each visible header, file and camera control in both themes. Dock initially hit Remove at 50% on the smallest card. Removing that expanded hit area fixed it.

| Width requested | Frame size | Body height | Viewer height | Misses at 100% / 50% |
| --- | --- | --- | --- | --- |
| 560 | 560 × 370 | 292 | 284 | 0 / 0 |
| 400 | 368 × 370 | 292 | 284 | 0 / 0 |
| 260 | 272 × 178 | 100 | 92 | 0 / 0 |

## Design examples

The previous frame at `6536eefc` put its 36 px header above the face and 76 px CAD tray below. In the new frame both rows fit inside. These crops of `?rafshim#/design` show the same specimens, with the old images at 1× and the new ones at 2×. The section examples use the selected state on the static specimen. A separate test selects real sections and checks the divider, opacity, lift and shadow.

| Example | Before | After |
| --- | --- | --- |
| 560 px CAD in daylight | ![Two rows outside](before-cad560-day.png) | ![One row inside](after-cad560-day.png) |
| 400 px cut at night | ![Cut before](before-cad400-night.png) | ![Cut after](after-cad400-night.png) |
| 260 px CAD at night | ![Small card before](before-cad260-night.png) | ![Small card after](after-cad260-night.png) |
| Selected note | ![Note before](before-note-day.png) | ![Note after](after-note-day.png) |
| Selected section | ![Stroke before](before-section-day.png) | ![Lift after](after-section-day.png) |
| Section at night | ![Rest](after-section-rest-night.png) | ![Active](after-section-night.png) |

## Visual review

These are judgments on the screenshots, scored out of ten. The old rows could cover a neighbouring card, which caps the earlier scores at five.

| Criterion | Before | After | Observation |
| --- | --- | --- | --- |
| Answers its question | 5 | 9 | File type and dimensions stay with the model. |
| Hierarchy | 5 | 9 | The divider sets the section title apart and the shadow identifies the selection. |
| Alignment | 5 | 9 | Both rows stay within the side edges, clear of the resize handle. |
| Density | 4 | 8 | The file controls occupy one line. Short cards show a smaller model. |
| Words | 5 | 8 | Cut and Note keep labels where space permits. Compact controls have names and tips. |
| Narrow widths | 4 | 8 | The look button cycles options and the paper picker folds down. Long dimensions use a tip. |
| States | 5 | 9 | Hover keeps the part in place. Tool mode takes over the same row. |

For future reviews, check adjacent cards and the hit areas of neighbouring actions at half zoom. A button can still look clear when the next control intercepts its centre.

## Checks

- Run `npm run dev` with an isolated local board, then inspect the card and section examples at `?rafshim#/design`. On the Grid, add a STEP file, frame it, move the pointer in and out and zoom with the wheel.
- Run `npm run e2e -w @foundation/client -- card-chrome.spec.ts section-chrome.spec.ts section-lines.spec.ts objects-together.spec.ts primitives-lift.spec.ts cad-object.spec.ts cad.spec.ts cad-feed.spec.ts card-paper.spec.ts form-tools.spec.ts:182`. All 47 scenarios passed across the focused runs, using synthetic content and stand-ins. The day and night walkthroughs run independently and wait for the models before checking their tools.
- The [GPU frame run](frames.json) passed on Edge at 1440 × 900 and 2× density. During a card drag the 95th percentile was 16.8 ms, with 4.3% of intervals over budget. Pinch zoom measured 16.7 ms at the 95th percentile. The log uses project-relative asset paths.

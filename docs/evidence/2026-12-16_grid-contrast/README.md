# Selected grid contrast

In All Grids, the selected name, arrow, grid icon, count, drag grip and plus use the same foreground. The selected background stays solid as the pointer crosses them. A 16 px square shows keyboard focus on the arrow without touching the grip or grid icon.

| Selected row | Before | After |
| --- | --- | --- |
| Day | ![Day before](before-rest-day.png) | ![Day after](after-rest-day.png) |
| Night | ![Night before](before-rest-night.png) | ![Night after](after-rest-night.png) |
| Day hover | ![Day hover before](before-hover-day.png) | ![Day hover after](after-hover-day.png) |
| Night hover | ![Night hover before](before-hover-night.png) | ![Night hover after](after-hover-night.png) |

## Measurements

Relative luminance contrast from computed browser colours against the selected fill at rest. The label already used the foreground shown in the last column.

| Theme | Previous arrow | Previous icon | Both now |
| --- | --- | --- | --- |
| Day | 1.18:1 | 1.06:1 | 6.38:1 |
| Night | 3.25:1 | 2.25:1 | 16.73:1 |

Checked the 260 px examples in `?rafshim#/design` and a selected grid containing a note in the live side pane at 2×. The extra captures show focus, folding by keyboard and the plus under the pointer. The day and night cases in `menu-arrange.spec.ts` compare each control to the label at rest and on hover, and check that the fill holds. The reorder check waits for the sorted rows to settle before dragging. The All Grids case in `panel-dock.spec.ts` also checks folding and opening a note.

Visual assessment out of ten, before and after. Clarity 5 → 9, hierarchy 5 → 9, alignment 5 → 9, density 5 → 9, words 5 → 9, narrow width 5 → 9 and states 3 → 9. The previously unreadable grid icon capped the original scores at five. The wording and spacing stayed the same.

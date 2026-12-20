# Sections and the Huddle lineup

[See both changes in a Grid](grid-day.png). The browser captures use sample people and a local Grid.

| Surface | Before | Day | Night |
| --- | --- | --- | --- |
| Section edge at 100% | [Overlapping strokes](section-before.png) | [Continuous dots](section-day.png) | [Continuous dots](section-night.png) |
| Resize | | [Selected](resize-day.png) | [Hover](resize-night.png) |
| Huddle in the design gallery | [Two rows](huddle-before.png) | [One row](huddle-day.png) | [One row](huddle-night.png) |
| Huddle in the Grid | | [Council](council-day.png) | [Council](council-night.png) |

## Checks

- Inspected the grid at 50%, 100% and 160% in both themes. The camera’s dots continue through the tinted surface. The resize guide stays 1.5 screen pixels wide. Tested arrow keys, Escape and pointer dragging.
- At 260, 400 and 560 px, the lobby fits three, four and six complete figures respectively. The row stays centered at 1100 px. Checked [narrow paging](narrow-night.png), [keyboard focus](focus-day.png) and [the end of the expanded list](more-day.png). The bar stays available while browsing.
- All 22 distinct browser tests passed across grid dots, section lines, channels, Huddle lobby, device timeline, meeting work, shared Council visibility and visiting members. The visitor test ran separately on its required client port using stand-ins. The repository check passed. Reran the client typecheck and tests after changing tooltip placement.

## Frame times

Edge at 1440 × 900 and 2× pixel density. Each cell lists the 95th percentile in milliseconds and the percentage of frames over budget. The 60 fps suite allows 20.8 ms and 5% respectively. The base was an unmodified export of `da954ec3`.

| Interaction | Base | Revised, first run | Revised, second run |
| --- | --- | --- | --- |
| Sign-in arrival | 16.8 / 3.2% | 33.2 / 5.1% | 16.8 / 4.4% |
| Pan | 16.7 / 0% | 16.7 / 0% | 16.7 / 0% |
| Zoom | 16.7 / 0.2% | 16.7 / 0.2% | 16.7 / 0.4% |
| Drag a card | 33.2 / 5% | 16.8 / 3.7% | 33.3 / 6.8% |
| Pan with live frames | 33.3 / 24.5% | 33.3 / 31.6% | 33.3 / 30.6% |
| Side pane and search | 16.8 / 3.8% | 16.8 / 4.2% | 33.1 / 5.1% |

The GPU suite failed on both builds. Panning with live frames missed the target on every run, with more late frames in both revised runs. The separate meeting camera and screen-share pan test passed. These browser checks did not exercise the packaged desktop app.

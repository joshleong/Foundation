# The council and the bottom bar

Can I see who I’m talking to, address one person or the whole group, and still get to my grid tools?

## Four seats on a grid

The original layout guessed how much space a name needed. It placed the group field over the last portrait and the Speak to all button. The new layout gives each name and portrait a shared column. The input forms the bottom edge of the row. Council controls have a separate column.

| Measurement at 1440 × 880, day | Before | After |
| --- | ---: | ---: |
| Gaps between consecutive names, rounded to CSS pixels | −14, −12, −10 | 8, 8, 8 |
| Width of the field for all four | 340 px | 728 px |
| Portrait bottom below the top of the field | 100 px | 0 px |
| Space between field and council controls | −40 px | 12 px |

[Before](before-light-all-1440.png) · [Day](final-light-all-1440.png) · [Night](final-dark-all-1440.png) · [Typing](final-dark-typing.png) · [Talking to one agent with the pane open](final-light-single.png)

## When space runs out

The strip measures both ends of the bar. It drops the empty star and duplicate favourites before moving actions into More tools. A window can have a wide toolbar and a narrow grid at the same time, depending on which panes are open. The thresholds use the available paper.

| View | What to check |
| --- | --- |
| [1200 px](final-light-all-1200.png) | Extra tools fold. Search, microphone and both menus still fit beside the council. |
| [1060 px](final-dark-all-1060.png) | The council steps up. Tools can use the whole row below it. |
| [400 px](final-light-all-400.png) and [scrolled to the end](final-dark-scrolled.png) | Scroll the portraits with a wheel or swipe. The field and vertical controls stay put. The partial next portrait cues the scroll. |
| [Search open](final-light-search.png) | Its bottom edge clears the names. On a short screen it temporarily takes the council’s place. |
| [260 px](final-dark-all-260.png) | One complete seat, a shared line, and access to the rest of the tools. |
| [200 px left beside a pane](final-paper200-open.png) | The vertical council buttons join the two rows of controls at the bottom. The full width above is free for the portrait and input. |
| [240 px left beside a pane](final-paper240-search.png) | Search fits between the top bar, right pane and names. |
| [Short window](final-short-search.png) and [after Escape](final-short-restore.png) | Search temporarily takes the council’s place. The typed draft survives. |
| [Section](final-light-section.png) and [half zoom, reduced motion](final-dark-section-half.png) | The shared line stays on the portraits’ lower edge in grid coordinates. |

The design examples use the same components. See the council in [day](final-light-design.png), [night](final-dark-design.png), [room](final-room-design.png), and [a paired conversation](final-light-pair.png). See the toolbar in [day](final-light-floor.png) and [night](final-dark-floor.png).

## Review

These ratings are a visual judgement out of ten. The covered button capped the original scores at five. The remaining trade-off is that a narrow window shows only some agents at once.

| Pass | Before | After |
| --- | ---: | ---: |
| Clear recipient | 3 | 9 |
| Hierarchy | 3 | 9 |
| Alignment | 2 | 9 |
| Density | 3 | 8 |
| Words | 5 | 8 |
| Narrow widths | 2 | 8 |
| States | 2 | 9 |

For a future jstack review of floating bars, measure the complete controls in their open states. Test the space left by both side panes, the timeline and neighbouring groups. Check the centre of each button receives the pointer, then try the last action after folding.

## Reproduction

Use the scripted test server with synthetic seats. Open `#/design/council` and `#/design/floor`. On a grid with four agents, tap Space, resize the window and open search. Return to the shared line, scroll to the last portrait, then select a single portrait. The browser checks in `apps/client/e2e/council-layout.spec.ts` use real bounding boxes and hit testing. The layout checks do not submit a prompt or start a microphone.

## Checks

The repository check passed with 1,860 tests passing and 8 skipped, plus type and security checks. A repeat run hit a timeout closing a browser in the server sign-in test. The subsequent full run passed. The plan check passed.

The 18 browser checks covered the council suite, the two layout cases, five bottom bar cases and the 320 px phone case. After the final narrow-pane adjustment, the four affected checks passed again, including search between the top bar, a pane and the council.

### Frame times

On a four-seat grid in Edge at 2×, toggle Speak to all every 600 ms for four open and close cycles after the portraits load. Sample consecutive animation frames over those 4.8 seconds. The project budget allows up to 5% of frames over 20.8 ms.

| Window | Frames | Median | 95th percentile | Over budget |
| --- | ---: | ---: | ---: | ---: |
| 1440 × 900 | 279 | 16.7 ms | 16.8 ms | 3.2% |
| 400 × 900 | 281 | 16.6 ms | 16.8 ms | 2.8% |

The separate application-wide Edge check missed budget on both runs. On the isolated run the 95th percentile was 33.3 ms for panning and dragging, 66.6 ms for the pane, search and command menu sequence, and 83.1 ms for camera framing. That test leaves the council closed. The WebKit test completed on Windows on a separate run. It checks the number of frames drawn on Windows and enforces its 60 fps target on Mac only. The Rune renderer was unavailable. [Measurements](measurements.json)

# Settings and server selection

The Settings button and the server switch share a band in the side menu. The band now owns the fill. The button’s transparent hit area reaches behind the pill, so clicking beside it still opens Settings. The pill uses the opposite colour pair and keeps the connection dot.

| Theme | Before | After |
| --- | --- | --- |
| Day | ![Day before](before-rest-day.png) | ![Day after](after-rest-day.png) |
| Night | ![Night before](before-rest-night.png) | ![Night after](after-rest-night.png) |

## Contrast

Measured from computed Chromium colours at rest, with the connected state and a synthetic account. The old fill covered the Settings label and icon entirely. Their new contrast matches the address.

| Element | Day before | Day after | Night before | Night after |
| --- | ---: | ---: | ---: | ---: |
| Server address | 1.06:1 | 6.38:1 | 2.25:1 | 16.73:1 |
| Arrow | 1.18:1 | 6.38:1 | 3.25:1 | 16.73:1 |
| Connected dot | 1.18:1 | 5.39:1 | 1.26:1 | 13.27:1 |

## Browser checks

In local Chromium, checked the long address on `#/design` and opened Settings from Today. The 2× captures show both keyboard targets, the open switch and the row at rest. The pill measures 24 px high inside a 44 px band. At 220 px only the address shortens. The label, arrow and pill fit at 220, 260, 400 and 560 px at full and half scale. The 560 px layout was forced for inspection because the menu normally stops at 420 px.

With the menu open, switching from day to night and back kept the pill and row in sync. The [day](touch-day.png) and [night](touch-night.png) captures at 375 px use Chromium touch emulation. The existing phone layout hides the address at window widths of 520 px and below. The dot and arrow keep their 44 px touch target.

`settings-row.spec.ts` failed in both themes before the change and passed in both after it. It checks the solid fill, clear hit area, text, glyph, pill and arrow at rest and on hover, then tabs to the switch and uses Enter and Escape.

Visual review out of ten. Clarity and states went from 2 to 9. Hierarchy, alignment, density, wording and narrow widths went from 5 to 9. The hidden label capped the original scores at five. The text stayed the same.

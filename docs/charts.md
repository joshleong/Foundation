# Charts

A chart card draws a table that is on the same grid. It holds which table and which columns, never a number, so an
edited cell moves the chart. This page is the standard every kind keeps. The shape is `packages/protocol/src/charts.ts`,
the drawing is `apps/client/src/charts/`, and the specimens are `#/design` → Cards → Every kind of chart.

## The look

- **Ink and one accent.** `--chart-5` is worn by what the chart is about: the series or row in `focus`, else the
  highest. Everything else is ink (`--chart-1`), one cool tone (`--chart-2`) and two greys. If two things need the
  accent, it is two charts.
- **Texture is what the numbers are.** Solid is measured or booked. Fine upright lines are projected. Dots are
  simulated. The key says the word as well, so it never rests on the texture alone.
- **A line has its shade.** Anything in order (years, months, hours) is a line with an area under it that fades out before
  zero. The shade belongs to the one series the chart is about; in an `area` every series has its own. Its highest point,
  or the end of a `figure`, is lit.
- **Said once.** When every mark can say its value there is no axis up the side. A headline is not said again on the line.
- **Guides recede.** Four round numbers at most, dotted lines at them, a ruler along the foot, small quiet type. Nothing has a box round it.
- **The title is the finding**, as a sentence. A headline is worked out from the cells, so it can't go stale. A pin is a
  few words standing on a point: the why, not the value.
- **Counting in dots says what one dot is.** Dots placed at random say so.
- **Drawn in once**, the first time it is seen, under a second and a half, and not at all with reduced motion.

## Its size

A few values stretched over a wide card read as empty. `chartRoom(points)` says how much room the numbers deserve, in type
sizes, and a drawing is held near it: five bars in a wide card stand together at its left. `chartCard(points)` is the same
as a card, and it is the size `add_chart` gives when nobody says one, so leave `w` and `h` out unless the place needs
another. Asked for much more room than that, the tool says so.

## Which kind

Try `area` first when the bottom is in order; bars are for things side by side.

| The question | Kinds |
|---|---|
| How much, side by side | `bar` `stacked` `dots` `lollipop` `waterfall` `meters` `bullet` `range` `funnel` |
| Over time, or along something | `line` `area` `step` `needles` `field` `band` `contours` `streams` `surface` `timeline` |
| How things relate | `scatter` `slope` `heat` `radial` `sankey` |
| Parts of a whole | `ring` `waffle` `treemap` |
| One number | `figure` |
| How a line of steps runs | `process` |

`needles`, `field` and `surface` show a shape; when a reader has to compare values, use `line` or `bar`. A `surface`
hides what stands behind it, so it takes at most five series and is for the impression, beside a table.

`process` is a simulation worked out from the table: each row a step, in order, and how long it takes one unit. A step
starts a unit when it is free and holds it while the next one's queue is full, so units pile up before the slowest, which
wears the accent. At rest it shows the line once it has settled; **Run** plays it from empty, and only a person's press
does. `target` names a column saying how often one is asked for. It knows the times and nothing else (no breakdowns, no
missing parts), and says so under the plot. The drawing stays plain data (`charts/process.ts` `LineArt`); `lineAt` says
where everything is at a moment.

## The spec

`type`, `table`, `x` and `series` are always there. Some kinds need more: `to` (sankey), `target` (bullet; `process` may have one), three series
low, middle, high (band), two columns (timeline: dates, or numbers when `unit` says minutes or days; rows with one name share a lane), numbers along the bottom (scatter). `size`, `group` and `label`
name columns for scatter and timeline. `focus`, `headline` and `pins` say what the chart is about. What can't be drawn
says why in a sentence, in the card and to the agent that asked.

## How it is built

`chartData(spec, table)` reads the cells once into `ChartPoints`. `chartScene(points, box)` is a pure function from
those points and a size in px to a `Scene`: shapes, words, and the stops a pointer or the arrow keys can rest on.
`ChartFace` puts any Scene on the page. The live card, the grid as it was, the design page and the tests all draw through
it. Many small marks are one path, so a field of two thousand dots is four elements.

To add a kind: a row in `CHART_KINDS`, a function that returns a Scene, a line in `charts/index.ts`, and a specimen.
`apps/client/test/chart-kinds.test.ts` runs every kind at every width against the same rules.

# Data: charts and numbers inside an app

Use this when a surface shows numbers a person reads, compares or acts on: a figure in a card, a
row of key figures, a chart in a panel, a live readout, a sparkline, a table of measurements, a
dashboard. In a tool, a number is the content, not decoration: it has a source, a unit, a precision,
an age and a state. `design/taste.md` sets the house rules (figures large, tabular and dark; labels
small and muted; units beside; colour is information; invented numbers and lorem are a tell; unknown
says unknown).

## First, the question

Every number and chart on a working screen answers a question the person brings. Write it down
before choosing a form: "is this run on time?", "which machine is the bottleneck?", "did the change
make it faster?". A chart that answers no question goes. A figure whose meaning needs a paragraph
needs a better label, a comparison, or a different figure.

## Choose the form

| The question | Form |
|---|---|
| What is the value now? | One figure with its unit, its age and its state |
| Is it normal? | The figure with a reference (target, limit, last week) and the difference |
| How did it change over time? | A line (continuous) or columns (discrete periods) |
| Which is largest? | Horizontal bars, sorted, labelled at the bar |
| What is the share of a whole? | A single stacked bar, or bars of the parts; a pie only for two or three parts |
| How are two quantities related? | A scatter, with the axes named and the outliers labelled |
| Where is the activity? | A heat map over the real layout (a floor, a calendar, a grid) |
| What exactly is each value? | A table (`design/craft/layout.md`, Tables and lists) |

- **A table beats a chart** when people look up exact values or compare few items on many
  attributes. A chart beats a table for shape, trend and outliers.
- **No chart type for novelty.** Radar, 3D bars, donuts with many slices and gauges for a single
  value are harder to read than the plain forms above.
- **Draw it on the object where the product has one.** A load on the truss itself, a queue as
  carriers in a lane, utilisation on the machine's own card: the twin is the chart
  (`design/taste.md`, "the object leads").

## Figures and key-figure rows

- **A figure has four parts:** the value (large, tabular, dark), the unit (smaller, muted, beside
  it), the label (small, muted, above or below), and, when it helps, a comparison (the change, the
  target, the limit).
- **A change says against what:** "+4.2 % on last week", not "+4.2 %". Use a true minus sign. Colour
  a change only when its direction is good or bad for the person, and pair the colour with the sign.
- **A figure that moves over time shows its recent history** (a short trend line beside it), with the
  onset marked when something changed. A sparkline that shows no history the person can read (no
  scale, no period, random wiggle) is decoration standing in for content: remove it.
- **The row of key figures is not a template.** A big number, a small label, three supporting
  stats and an accent, repeated in four equal tiles, is the generated dashboard's signature
  (`design/review/tells.md`). Show the figures this person acts on, at sizes that follow their
  importance, grouped by what they are about; if one figure matters most, it is larger and alone.
- **Progress rings and gauges** only for a true fraction of a known whole (a build at 62 %, a quota),
  never as an ornament around a count.

## Axes, labels and legends

- **Label directly.** Put the series name at the end of its line or on the bar, not in a legend the
  eye must shuttle to. A legend only when direct labels would collide, and then in the order the
  series appear.
- **Axes name the quantity and the unit** once ("Load (kN)"). Tick labels in tabular figures, as few
  as needed to read values (four to six on an axis), at round numbers.
- **Start bars at zero.** A line chart may start above zero when the variation is the point, and
  then says so with its axis.
- **Time runs left to right,** with dates in the person's locale and time zone, and gaps where there
  was no data (a line drawn across a gap invents values).
- **Gridlines are hairlines and faint,** or absent; the data is darker than anything that frames it.
- **Annotate events** (a deploy, a change of setting, an alarm) on the chart where they happened,
  with a short label.

## Colour in data

- **Series colours come from the project's data tokens,** in a fixed order, and a series keeps its
  colour on every chart of the product (`design/craft/colour.md`).
- **Categorical colours differ in lightness as well as hue,** so they survive greyscale and colour
  blindness; beyond five or six series, group the rest as "other" or use small multiples.
- **Sequential data** (low to high) uses one hue from light to dark; **diverging data** (below and
  above a midpoint) uses two hues meeting at a neutral.
- **State colours are kept for state.** Red in a chart means the same as red in a status: bad. Do not
  use the error colour as a series colour.
- **Highlight by contrast, not by adding colour:** the series in question in its colour, the others
  in a neutral grey.
- **Colour is never the only code:** a dash pattern, a marker shape, a direct label or position
  carries the same meaning.

## Numbers

- **Precision matches the measurement.** Round to what the source supports and what the decision
  needs. Three significant figures is usually enough on a chart; a table may show more.
- **Format per locale** with `Intl.NumberFormat` (thousands separators, decimal mark, currency,
  percent, compact notation such as 12.4 k), never by string concatenation.
- **Abbreviate with care:** 12.4 k in a chart label or a tile, with the exact value on hover or in
  the table.
- **Units:** one per quantity per screen, SI where the domain uses it, converted rather than mixed
  (`design/craft/words.md`, Units and numbers).
- **Unknown, missing and zero are different.** Unknown says "unknown"; missing data leaves a gap; zero
  is drawn as zero. A dash that could be read as a value is not allowed.
- **Age is part of the value.** Data that is not live shows when it was measured ("as of 14:02");
  stale data is marked stale.

## States of a chart

A chart has every state a surface has (`design/craft/states.md`):

- **Loading:** the chart's frame (axes, title, size) is drawn at once; a skeleton of the plot area,
  never a spinner where the data will be; no layout shift when the data arrives.
- **Empty:** the frame with one line on why there is no data and how to get some ("No runs in this
  period. Widen the range").
- **Partial:** what arrived is drawn; a note says what is missing ("3 of 12 sensors reporting").
- **Error:** the frame with what failed and a retry.
- **Stale:** the data, its age, and a refresh.
- **Live:** new points append without redrawing or re-scaling the whole chart every tick; the axis
  re-scales in steps, smoothly, not on every point; motion shows the change, not decoration
  (`design/motion/`).

## Interaction

- **A readout on hover and on keyboard focus:** a crosshair or a highlighted point with the exact
  value, its unit and its time, in tabular figures, placed so it does not cover the point. The same
  readout is reachable by touch (press and hold) and by keys (arrows move between points).
- **Zoom and pan** on time series where history is long: a brush over an overview, or drag to zoom,
  with a clear way back to the full range.
- **Filter from the chart:** pressing a series or a bar filters the related table or view, and the
  filter shows as a removable chip.
- **Linked views:** a point picked in one chart is marked in the others and in the table.
- **Export** what the person sees (the data as CSV, the chart as an image) where people will want
  to.

## Large and live data

- Aggregate before drawing: thousands of points on a few hundred pixels are drawn as a min and max
  per pixel column, or binned, not as every point.
- Use canvas or WebGL when SVG or the DOM cannot keep up (tens of thousands of marks), and keep
  labels and readouts in the DOM for crispness and accessibility (`design/craft/performance.md`).
- Throttle live updates to what the eye can follow (a few times a second for a readout, once a second
  for a chart), and pause when the chart is off screen or the window hidden.
- Animate transitions between data states (a new range, a new filter) briefly, so the person can
  follow what changed; never animate every tick.

## Honesty

- **Real data, or labelled synthetic data.** Demonstration data is design material and is authored
  at full fidelity (plausible values, units, variation, one state worth seeing), and it is labelled
  as synthetic wherever it appears. A placeholder number that looks measured is a lie on a working
  screen.
- **No chart without a source.** Every chart and number has data behind it in the product; a chart
  drawn for the screenshot is removed.
- **No truncated axes that exaggerate,** no dual axes that suggest a correlation, no smoothing that
  hides an outlier the person needs to see.
- **Say the method** where a figure is computed (an average over what, a forecast from what), in a
  tooltip or a footnote.

## Accessibility

- Every chart has a text alternative: a short summary of what it shows ("Throughput rose from 1,800
  to 2,100 a day after the second line opened") and the data as a table one press away.
- Marks and lines meet 3:1 against the ground; text meets 4.5:1.
- The readout is reachable by keyboard and announced to screen readers.
- Motion in charts respects reduced motion: the end state at once.

## Verify

- Each chart and figure answers a named question.
- With the colours turned to greyscale, every series and state is still told apart.
- Values line up, carry their unit once, and show no false precision.
- Loading, empty, partial, error, stale and live states each exist and look designed.
- The readout works by pointer, touch and keyboard.
- Nothing on screen is a number without a source or a decoration in a chart's clothes.

When the data reads true, finish with `design/review/polish.md`.

Source: adapted from the data rules spread through impeccable reference/mode-operate.md, reference/operate.md, reference/colorize.md, reference/overdrive.md, reference/craft-floor.md and reference/new-work.md (its reference/visualize.md is about generating picture comps and is not carried over), Apache-2.0; changed for jstack.

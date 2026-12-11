# Layout, density and alignment

Use this when a surface reads in the wrong order, groups the wrong things, feels cramped or
scattered, or does not line up: a screen's regions, a toolbar, an inspector, a table, a list, a
dialog, the chrome around a canvas. Layout turns the product's priorities into reading order,
grouping, rhythm and usable space. Diagnose the structural problem before moving boxes. It changes
structure inside the established look; a new look is `design/craft/shape.md`. The house rules it
builds on are in `design/taste.md` (the 4 px grid, equal insets) and `design/panels.md` (gestalt,
one frame and a few regions).

## Mode

- **Operate and Read:** predictable structure, steady density and a navigable order are
  affordances. A person returns to the same place for the same thing.
- **Experience:** the object takes the room; the chrome is a frame around it, flush and quiet.
- **Native:** follow the platform section of `design/craft/adapt.md` for navigation, insets and
  touch targets.

## Two separate assessments

Run these apart, so the second does not anchor the first. When the `Agent` tool is there, start
each as its own jstack worker; otherwise run them yourself in this order.

1. **Layout assessment.** Look at representative states and widths in the captures. Answer every
   question with a picture or a line of source:
   - **Reading order:** the squint test. With detail blurred, can you still name the primary
     element, the secondary element and the major groups, in order?
   - **Grouping:** are related items close and distinct groups apart, or are boxes making up for
     weak nearness?
   - **Rhythm:** do tight and generous intervals make a deliberate cadence, or is one spacing value
     repeated until everything weighs the same?
   - **Structure:** does the arrangement of regions match the content and the task? Are repeated
     cards, columns or rows truly equivalent, or a framework default?
   - **Density:** does the amount of information per region fit how often it is used, how complex
     the decision is, and the mode?
   - **Adaptation:** at narrow, middle and wide windows, zoomed, and with long localised text, what
     reorders, collapses, wraps, scrolls or stays fixed? Does keyboard focus order still follow the
     visual order?
   - **Extremes:** do long content, empty states, overlays, sticky elements, safe areas and small
     targets expose structural failures?
2. **Mechanical scan.** Measure what the eye guesses at, in the running app through the session's
   browser tool or with the project's design gates (`project.md`): computed paddings and gaps
   against the spacing scale, values off the 4 px grid, overflow, stacking order, elements clipped
   by a scrolling ancestor, left edges that miss the column lines by a pixel or two. Keep these
   numbers out of the first assessment, then put both together before editing. A clean scan cannot
   prove hierarchy or rhythm.

## Set the spatial thesis

Before editing, name:

- the primary reading or task path;
- what belongs together and what must part;
- which element leads and which supports;
- the intended density and spacing rhythm;
- how the structure changes across window sizes, input modes and content extremes.

Choose the simplest structure that expresses those relationships. Use layout primitives for the
relationships they control (a grid for two-dimensional alignment, a stack for a sequence, a cluster
for a wrapping row of chips), and name reusable spacing and container roles for their purpose.

## Apply

- Group by meaning. Use nearness before adding a container or decoration.
- Make rhythm from deliberate contrast between tight and generous intervals: 4 to 8 px inside a
  group, 16 to 24 between groups, a hairline between regions (`design/panels.md`).
- Use the spacing scale, never one-off values. A 4 px base gives the middle steps an 8-only scale
  misses.
- Let hierarchy follow the product's priority, not the framework's defaults.
- Keep distinct content visibly distinct without turning every group into a boxed component.
- Make responsive behaviour structural: reorder, collapse, reflow or reveal by what stays
  important.
- Prefer components that respond to their container when one component appears in several places
  (a list row in a narrow side panel and in a wide main region).
- Use `gap` for sibling rhythm when it states the relationship more directly than child margins.
- Keep hit targets usable even when the visible mark is small: the target can be larger than the
  icon.
- Use depth only where it says state or hierarchy.
- Make optical corrections only after looking at the rendered result.

Variation is not a goal. Repetition supports recognition; break it only where the content or the
priority changes.

## Regions and the frame

A screen is a few regions that meet at hairlines: a list, the work, an inspector, a foot. Each has
one job and one name (`design/panels.md`).

- **Fixed and fluid.** Decide which regions keep their width and which take the rest. Navigation
  and inspectors usually hold a width (240 to 320 px is common for a side list, 280 to 360 for an
  inspector); the work region takes what is left. The work region is never the one squeezed first.
- **Resizable splits** have a minimum for every pane, a sensible default, a remembered size, and a
  visible handle with a target of at least 8 px across even when the line is 1 px. Double-click on
  a handle restores the default.
- **Collapse order.** Write down which region folds first as the window narrows (usually the
  inspector, then the list), and what replaces it (a toggle in the bar, an overlay drawer). A
  folded region keeps a way back in the same place.
- **Heads align.** Region heads share one height and one baseline across the frame. A toolbar that
  is 40 px in one region and 36 in the next reads as two products.
- **The grid closes.** Columns and gutters add up to the region's width; cards in a row share a
  height; rows of chips end on one edge or wrap as whole rows.
- **Scroll belongs to one region.** The work scrolls; the frame does not. Two nested scroll areas
  on the same axis trap the wheel. A sticky head stays inside its own region.

## Toolbars

- **Group by kind, part by space.** Tools of one kind sit together with a 4 px gap; groups are
  parted by 8 to 12 px or a short hairline divider. Different kinds (what you add, who works here,
  what runs here) never share one undivided bar.
- **Order by frequency and by flow.** The most used tool at the start of the reading direction;
  the primary action at the end, in the same place on every screen.
- **One height, one icon size.** Every button in a bar shares a height from the control scale and an
  icon size matched to the text beside it (`design/taste.md`). Icon-only buttons are square.
- **Overflow is designed.** When the bar runs out of room, the least used group folds into a "more"
  menu, as whole groups, from the end opposite the primary action. A tool never wraps onto a second
  line of the bar.
- **State in the bar.** A toggled tool shows its pressed state by tone, not by a thick outline;
  a disabled tool stays in place (a tool that appears and disappears moves its neighbours).

## Inspectors and property panels

- **Two columns: label and value.** Labels share one left edge, values share another; the label
  column takes the width of its usual longest label, not of the longest possible one (long labels
  wrap or truncate with the full text on hover). A right-aligned label column suits a narrow panel
  where labels vary a lot in length; pick one and keep it across the product.
- **Rows on a rhythm.** One row height for single-line controls (often 28 or 32 px on a desktop
  tool), with groups parted by a heading in the section-label role and 12 to 16 px above it.
- **Units sit with the value,** in the input's own trailing edge or just after it, smaller and
  muted (`design/craft/words.md`).
- **Related numbers on one row.** X and Y, width and height, min and max sit side by side in equal
  columns, not on separate rows.
- **Fold what is rare.** Advanced groups fold closed by default and remember their state per
  person. A folded group shows how many settings it holds or whether any is changed from default.
- **Mixed values.** When several things are picked and a property differs, the field says "Mixed",
  not a blank and not the first item's value.

## Tables and lists

- **Row height sets the density.** Typical desktop heights: 28 px compact, 32 to 36 px default, 40
  to 44 px comfortable; on touch, 44 px and up. Offer a density choice only if people truly differ
  in what they need; otherwise choose one.
- **Alignment by kind.** Text and identifiers align left (start). Numbers align right (end) with
  tabular figures, so digits line up by place; a column of decimals keeps a fixed number of places.
  Dates align as a fixed format. Status marks centre only when they are a single icon. A header
  aligns with its column's content.
- **Cell padding is equal left and right** and on the grid (8 or 12 px), with the first and last
  columns' outer padding matching the table's inset.
- **The header is told apart by weight and a rule,** not by a box (`design/tables.md` where the
  skill has it). It sticks when the table scrolls inside its region.
- **Column widths from content.** Fixed widths for short, predictable columns (status, dates,
  figures); the remaining width goes to the main text column. A column is never narrower than its
  header word.
- **Many rows are virtualised** (see `design/craft/performance.md`); many columns keep the first
  (identifying) column pinned.
- **Zebra stripes are a last resort.** A hairline between rows, or none with enough row height,
  reads cleaner; a hover tone shows the row under the pointer.

## Canvases and viewports

- **The canvas is the work region.** Chrome around it is a frame: flush to the edges, quiet, the
  same tone as other chrome.
- **Floating controls are anchored.** A control over the canvas belongs to a corner or an edge of
  the canvas, with a fixed inset on the grid, and keeps that place at every zoom. Nothing floats in
  the middle of the work without being attached to the thing it is about.
- **Chrome does not scale with canvas zoom.** Toolbars, labels on handles and selection rings keep
  their screen size; the work scales.
- **Labels on the work** (dimensions, tags, names) avoid the object's own edges, stay readable at
  the zoom range people use, and give way (fade or collapse) rather than overlap when crowded.
- **The canvas keeps room.** Overlays and inspectors never cover the object being worked on by
  default; when a panel opens over the canvas, the view pans so the selection stays visible.

## Dialogs, popovers and menus

- A popover opens next to what opened it, flips to stay on screen, and never covers its own
  trigger.
- A dialog is sized to its content up to a maximum, centred in the window (not the viewport of a
  sub-region), with its actions at the end of the reading path in a consistent order across the
  product.
- A menu is one page; `design/panels.md` (Menus) has the rules.

## Alignment

- **Two or three left edges per region,** reused. Follow the left edge of the text down a panel,
  then across panels; every extra x position is a finding.
- **Baselines over boxes.** Text in a row shares a baseline; an icon beside text is centred on the
  text's x-height or cap height, not on the box.
- **Equal insets.** Inside one container, insets are equal on all sides unless a rule says
  otherwise, and on the grid.
- **Optical centring.** A play triangle, an arrow or a chevron is centred by its visual mass, not by
  its box; check at 2x.
- **Number columns** line up on the decimal or the last digit, not on the left edge.
- **Hairlines land on pixels.** A 1 px line at a fractional position blurs into two grey pixels;
  check transforms and sub-pixel offsets on high-density screens (`design/craft/adapt.md`).

## Density

Density is chosen, not suffered.

- **Frequency raises density.** A screen used all day by an expert carries more per region than a
  screen visited once a month. A settings page can breathe; a trading table cannot.
- **Decision complexity lowers it.** Where a person compares and decides, give the compared items
  room and put them side by side.
- **Density is not cramping.** Dense means more information per region with clear grouping, not
  less padding. Text never touches the edge of a coloured or bordered container: at least 8 px
  inside it, 12 to 16 where there is room.
- **Room is not emptiness.** A sparse region with nothing to show is an empty state to design
  (`design/craft/states.md`), not white space to admire.

## Verify

- The squint test still shows the primary element, the secondary and the major groups in order.
- The reading and task path stays clear at every supported window size.
- Related content groups by itself; unrelated content does not blur together.
- Tight and generous spacing make an intentional rhythm, not a monotone.
- Density matches how often the surface is used and how complex its content is.
- Long text, empty states, localisation, zoom and live data do not break the structure.
- Keyboard focus, touch and screen-reader order agree with the visual order.
- The final mechanical scan has no unexplained finding.

Answer each with a picture or a line of source, then run the scan again. A bare "yes" is not
verification. When the structure holds, finish with `design/review/polish.md`.

Source: adapted from impeccable reference/layout.md, with parts of reference/operate.md, Apache-2.0; changed for jstack.

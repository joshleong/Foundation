# Panels, studios and the building interface

The screens people build in: a tool's panel, a studio's page, the side list, a drawer, a library
strip. The owner's review of one such screen, in his words: "bad padding, layout, colors", "bad
typography design", "bad physicality, card design", "bad animation", "bad generic default image",
"what is this?" (of a decorative banner), "floating, not situated". Each is a rule below.

## Gestalt first

- **One frame, a few regions.** A screen is a small number of regions that meet at hairlines:
  a list, the work, an inspector, a foot. Each region has one job and one name. Regions align to
  one column grid; their heads share one baseline and one height.
- **Group by nearness, not boxes.** Things that belong together sit 4 to 8 px apart; groups sit
  16 to 24 apart; regions are parted by a hairline. A box round a group is the last resort, and
  a box inside a box is a fault.
- **One reading order.** Top left is what this is; then what you set; then what it makes; the
  one action sits at the end of that path, in the same place on every screen.
- **Everything is situated.** Nothing floats over the work without an anchor: a library strip is
  the foot of its region, flush to its edges; a drawer is a column of the frame with a hairline,
  not a card hovering over the page with a shadow; a status line belongs to a bar.
- **The grid closes.** Columns and gutters add up to the region's width; cards in a row share a
  height; rows of chips end on one edge or wrap as whole rows.

## Typography

- One family, two weights, the scale's sizes only. A region's title is the 15 px role in
  semibold; a section label inside it is the 11 px role, muted, not bold, not capitals unless it
  is an eyebrow; running text is 13 with a 20 px line; controls are 12.
- **A measure.** Running text is 45 to 70 characters wide; it never runs to the edge of a wide
  panel and never breaks one orphan word onto a line (balance short lines).
- Titles do not repeat: a drawer whose bar says the tool's name does not print the name again as
  a headline under it.
- A description is one sentence that says what the thing does for the person. Disclaimers,
  licences and where keys are kept go in one muted line at the foot or behind an info key.
- Truncation is designed: one line and an ellipsis with the full text on hover, or wrap at word
  boundaries with a set line count. Never clipped mid-glyph by a neighbour.

## Colour and pictures

- Chrome is neutral. A studio is not themed with its own dark banner, gradient or glow.
- **No decoration that asks "what is this?"** Every picture, mark and shape on a working screen
  is either the person's own work, a live preview of what will be made, or a control. A hero
  banner, an ornamental reticle or a stock illustration is removed, not restyled.
- **No generic default image.** Before there is work, the stage shows an honest empty state in
  the frame's true shape (the aspect ratio that will be made, its safe areas or guides if the tool
  has them) with one line on what to do first. The first real output replaces it.
- State chips (Ready, Web only, Ordinary project) are quiet: muted text on the carrier tone, a
  state colour only as a 6 px dot and only when the state needs attention.

## Cards and tiles in a panel

- A tile that starts something (a tool, a template) is a flat face with a hairline: icon, name,
  and at most one muted line. It is flat at rest, a tone step when pointed at, and gains a shadow
  only when it is picked up to be dragged.
- A secondary action on a tile (push to the board) appears on hover or focus inside the tile's
  own corner, on the 4 px grid; it never overlaps the tile's edge or sits half outside it.
- "Add to board" style actions are ordinary buttons at the end of the reading path, the button
  height from the scale, never a giant tile with a heavy bottom edge.
- Lists of options (engines, formats, lenses) are rows or one segmented control, not a pile of
  bordered cards and not a cloud of pills of different widths. Many options: a list with a
  filter, the chosen one marked once.

## Motion

- A drawer or panel opens as a slide of its own region on the shared clock, with its content
  already laid out; nothing cross-fades through other content, nothing draws a line through an
  icon, nothing overlaps mid-way. If two things would overlap during a transition, one leaves
  before the other arrives.
- Hover and press are tone steps and a small press scale. No bounce on chrome. Springs are for
  things that are held (`play.md`).
- Reduced motion: the end state, at once.

## Check

- Squint at the screen: three or four regions, one dark thing per region.
- Draw the column lines: does every left edge sit on one?
- Read only the 15 px titles and the buttons: is the path through the screen clear?
- Point at anything decorative and ask the owner's question: "what is this?"
- Is anything floating? Give it an edge to belong to.

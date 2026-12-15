# The floor: the flow as an isometric factory

Read this before building or changing an isometric view of a flow, a facility or a twin: the floor,
its stations, roads and carriers, and how words and cards lie on its planes. How it pans, zooms and
takes the wheel is `canvas.md`; the flat flow it mirrors is `flow.md`.

A second way to see the same flow: a tilted, gridded floor where stations are blocks, lanes are
painted routes and carriers drive between bays. It is the same data and the same rules as the flat
flow, never a second model.

- **Projection:** dimetric 2:1 (a 30° floor), orthographic, no perspective. The flat flow's x and
  y are the floor's two axes; each station stands near where its card lies, on cells (see
  "Construction"), so the flow keeps its shape between modes.
- **The grid is the place.** A faint dashed grid on the floor, bay labels along its edges
  (S1, S2 …), and stations snapped to it. In this mode moving a station snaps; it does not float.
- **Stations are objects:** each a small solid that stands for what its card is (a ruled sheet for
  text, a framed panel for an image, a turntable for a model), white tops, two grey side tones,
  hairline edges, on a plinth of whole cells. Height says something real or nothing. A group or frame is a marked zone on the floor, hatched if it is
  held or closed.
- **Lanes are routes on the floor, on roads.** "I think the light grey routes below the data
  lines are important as well ... we want to capture some of the highway, road like city like
  routes between the cards, and do some animation of the flow of data" (the owner, 2026-12-06).
  Every lane drives on a pale road bed laid in the aisles: a street where one route runs, a wider
  highway with a faint dashed line between lanes where several share an aisle (capped at the
  aisle), a rounded pad where roads turn, meet or cross (a crossing is an intersection, never a
  gap cut in a line), and a short driveway from the road into each bay used, narrowing to the
  dock. Roads are the pale floor tone with a hairline kerb, quieter than the stations, no hue.
  The lines stay on top, each in its lane, thin, in its kind's colour; the route in question is a
  thin double line with waypoint dots at its turns.
- **Carriers** are small dark discs, moving on the routes during a run and parking in a bay.
  They leave the source one at a time, drive in their lane at one speed, brake into a line on the
  driveway while the station is still working (never overlapping), and dock one at a time; the
  dock fills and the station presses down once as each lands. While work flows, small ticks travel
  the line the way it goes and the road under it brightens a step; after the run the routes it used
  keep a faint trace that fades. Nothing moves at rest. Reduced motion: no travel and no ticks;
  the roads brighten and the docks fill. A marker over a block (a dark rounded square with an icon, or a count) says
  something there needs a person.
- **On the planes.** "Render things on the isometric plane as much as possible during isometric
  mode." Titles and kind marks lie on a station's top or stand on its front side; grid codes, zone
  names, bay labels and tags lie on the floor along their axis; pictures sit in projection on
  their panels. Everything uses the floor's one matrix. Choose the plane where a line reads left to
  right, keep its effective height at 11 px or more at the fitted zoom (scale it up or hide it;
  never stand it upright to rescue it), and keep figures tabular. Only the product's own chrome
  (bars, the dock, the zoom and mode keys, tooltips) stays flat.
- **Colour:** near-monochrome floor. One hue at a time for the selected route; state colours for
  markers. The floor is where restraint pays most.
- **The card is on the floor too.** Selecting a station lays its real card on the floor plane
  beside it (or stands it as a sheet on one of the two upright planes), live and clickable, placed
  where it does not cover the routes it belongs to. "Open flat" returns to the flat flow for long edits.
- **It plays like a game:** pan by dragging the floor, zoom to the pointer, click a block to
  select, drag it along the grid, drag from a bay to lay a route, press run and watch. Arrow keys
  move the selection between neighbours; everything reachable in the flat flow is reachable here.
- A mode key (flat / floor) sits with the zoom controls, with the same icon pair everywhere.
- **It never takes the scroll.** A floor shown inside a scrolling page lets the plain wheel scroll
  the page; zoom takes the modifier or a pinch, with a hint (`canvas.md`).
- **Every live state says its source and age** (a machine heard it, a sensor read it, a person
  tapped it, a model planned it, a demo made it up). A twin that shows planned work as if it were
  measured is lying (`craft/data.md`, Honesty).
- **Reduced motion:** no idle animation, camera and mode changes at once, and the roads and docks
  say what the carriers would have shown.

Build order when adding the floor to a product: read-only view of the live flow first (blocks,
routes, carriers during a run, select to open); then moving and routing; then anything new.

## Construction

The rules a floor is built to, so nothing on it intersects and every part reads as one solid world.

- **One projection.** Dimetric 2:1, the pixel kind: a step along either floor axis is one px across
  and half a px down; heights rise straight up. At 100 % the world sits on a half pixel, so a
  1 px upright edge is one crisp pixel. Strokes do not scale with zoom.
- **Cells and aisles.** The floor is a grid of square cells. A station takes a whole block of cells,
  sized from its card, snapped near where its card lies with the flow scaled down. A collision is
  pushed along the flow, so left-to-right order holds; wide empty stretches close up. At least one
  free cell, an aisle, lies between any two footprints. A group is a zone of whole cells round its
  members with an aisle inside its border, placed as one unit. The layout is derived and stable:
  the same flow gives the same floor, and nothing of it is stored.
- **Routes in the aisles.** A route runs only through free cells, along the two floor axes, from a
  bay on the downstream side to a bay on the upstream side, with rounded turns. Routes sharing an
  aisle keep their own evenly spaced lanes. Crossings are at right angles in an aisle, on a pad.
  Prove it with data: no run inside a footprint, no two runs on one line.
- **Roads from the routes.** The network is derived from the routed lanes, never drawn by hand:
  each row or column stretch between two breaks (a junction, or the end of its routes) is one
  road, as wide as the spread of the lanes on it plus a margin; a cell where roads leave in two
  directions that are not straight on, or in three or four, is a junction; each bay a route uses
  has one driveway. Draw every shape twice, a kerb a hairline wider then the bed, so the network
  reads as one surface with one outline. Prove it with data: every run lies on a road, a pad or a
  driveway; nothing lies on a footprint; every crossing has a pad.
- **The object kit.** Every object is built from boxes in floor units by one function that returns
  the three faces a viewer sees. One table maps what a card is to its object, with a plain block
  for anything not in it. Objects are quiet and near-monochrome; the kind's colour is one small
  tile and the bay docks. Heights come from a short scale (4, 8, 16, 28).
- **One light.** Tops are paper, faces turned down and left the lighter grey, faces turned down and
  right the darker, one hairline edge everywhere. Night keeps the order of the tones.
- **Painter's order** follows the footprints: an object wholly behind another along either axis is
  drawn first. Aisles make that exact. Ground marks (grid, zones, routes, carriers) are drawn
  under every object.
- **On the planes, legible.** Words use the floor's matrix and step up in size as the floor zooms
  out; below 11 px on screen they hide. The card shown for a station lies on the floor too, live,
  placed out from the station a cell at a time until it covers no station and none of its own
  routes, and the view moves to show it.

# Agent cities

A city is a card on a grid where agents live and build. From the grid it is seen as from a plane, by day and by night;
full screen it can be flown over closer, or stood in, in three dimensions. (2026-12-23, Josh: "make them citizens of
these top down cities", "in a civilization game like way".)

Nothing in a city is drawn by hand and nothing is there that nobody made. Its citizens lay land, streets, districts and
landmarks; the picture is worked out from those.

## What a city holds

One card (`panel: "city"`) and its entries in the server-only `cities` map (`packages/protocol/src/cities.ts`). The
ground is 1600 by 1000 m.

| Entry | What it is |
|---|---|
| citizen | An agent who lives here: a council seat, or a connected agent under the name it goes by |
| land, street, district | Water, park or square; street, avenue, highway or rail; a plan the houses are filled in from |
| building | A landmark made of parts, with its reason. A part is a single solid (box, round, dome, gable, spire) or a whole form (terrace, stack, fins, frame, vault, drum, hoop, rise) |
| memory | What a citizen worked on, made or thought, or a friend it made. Its citizen's own |
| custom | A way of doing things. One citizen proposes it; it is the city's once two keep it |

A city's age (Open ground to Metropolis), its goods, its friendships and its trade are read from these and never stored.

## Who can do what

- An agent uses the tools `found_city`, `read_city`, `settle_in_city`, `build_in_city`, `remember_in_city`,
  `keep_custom`, `link_cities` and `remove_from_city`. A build is all or nothing, and a site in water, on a street or
  over another landmark is refused with the reason. Taking something out needs `confirm`, and an agent takes out only
  its own.
- Who made a thing is the session's to say. A viewer reads. A run that has read beyond the grid writes nothing here.
- **A day** starts only on a person's press, which says how many runs it starts and for whom. It is one run a citizen,
  each on its seat's own model, one day at a time, and Stop calls them back (`apps/server/src/cityday.ts`). A citizen is
  given what it remembers, and may work on the grid's other cards that day as well as in the city.

## Ways and trade

A link between two city cards is a way: a highway; a railway once both have a station; an air route once both have an
airfield. It carries what one makes and the other needs. A way leaves each city where that city's own road or line runs
off its ground (`apps/client/src/city/routes.ts`), on the side where both have one if there is room to turn, is as wide
as those roads, follows the city when it is moved, and takes the ordinary wire's
route when another card stands between.

## On its section

A city has no card round it on the grid (2026-12-25, Josh: "They don't have to be contained in cards, they can just live
in the sections"). Its ground is its section's: what was made is there, with a little of the ground round it, and past
that it fades (`groundMask` in `draw.ts`). A road that goes on to another city runs to the edge, and the way between them
takes it up. In the data it is still a panel, with a place, links and permissions like any other: it is picked, moved and
sized as one, and its bar and outline show while it is picked. Full screen it keeps all its ground.

## Towns: a city laid out for a kind of work

A city founded with a `work` is a town (2026-12-30, Josh: "generate different cities of these buildings to represent
different types of work"). Its ground is 240 by 216 m, small enough that a person can be seen on it, and on the grid it
is looked at from the south at 40° like a white model on a table. The founder lays it out in one go, the same for the
same work and seed (`generateTown`, `packages/protocol/src/towns.ts`):

| Work | Laid out as | At its heart |
|---|---|---|
| care | rings of paths round a hearth | Hearth House, a large ring house |
| making | two lanes of workshops, joined by cuts | the Drafting Tower, two leaning plates |
| study | a square walk round a lawn, and walks out from it | the Library, its roof falling to an open court |
| design | one walk that bends, and lanes off it | the Hung Room, a roof hung between two houses |
| growing | paths that branch like a stem | the Granary, under a lawn that lifts |
| trade | a market street and its lanes | the Exchange, an open hall under one folded plate |

Its buildings come from sixteen forms (`TOWN_FORMS`; raised in `apps/client/src/city/town/forms.ts`). The ring is a tulou:
an earth wall round a court, galleries of rooms, its roof rising over the gate. The others are pitched, curved and hung
roofs, walls that come up out of the ground, and tree wells: a sunken seat round a tree. An agent builds in a town by
naming a form and a place, and its door turns to the nearest path or sidewalk. A town has no districts.

**Streets** (`packages/protocol/src/townways.ts`). A town has three kinds: a path for feet (2.4 m), a road (9 m: two
lanes between two sidewalks) and a track (a railway of two lines along its south side). Each work has layouts of its own
(`townplans.ts`), and the seed picks one, turns it and bends it. Homes gather in neighbourhoods, each with a name; a car
park has its bays along a road. People walk on sidewalks and cross at the crossings. All of it follows from the lines the
town keeps, so the server that turns a door and the client that draws a kerb agree. A town founded before this keeps its paths.

**Cars and trains** (`traffic.ts`). Where a car is follows from the clock: it has a bay of its own, drives to another
part of town or out of it, and backs out when it leaves. It waits for whoever is in front of it. Trains stop at the
station and go on along the railway to the next town, over the ground between them, on the line kept for that direction.
A town with no railway to anywhere has one train standing at its station. All of this is scenery; it carries no goods and
costs nothing.

**Homes and work.** Whoever settles is given a home (the ring houses fill first) and a place of work, and may build its
own. `walk.ts` works out where everyone is from the clock alone, so everyone watching sees the same: from home to work,
to a friend, to a place it remembers, to sit in a tree well, along the paths. A citizen whose run is at work goes to its
place of work and stays there until the run ends. A name says where its citizen is going, dots show the way ahead, and
picking a citizen shows the whole way. The strolling is a drawing of a day, not a record of one: what a citizen did is
in its memories and in what it built.

**The drawing** (`studio.ts`). Sixteen directions of light a pass, five from the sun and eleven from the sky, each with
its shadow, added up over passes until the shade is soft. The ground is not drawn, only the shade on it, so a town
stands on its section's own paper. On the grid it is a still, taken by one renderer that serves every town, the largest
on screen first. Full screen it is live: drag to move, wheel to come closer, right-drag or the buttons to turn, and the
slider for the town as it stood. While it turns it is lit in up to four lights that are kept, and the rest of the light
is added once it stops.

**Zooming, as on a map** (2026-12-30, Josh: "treat it like a google maps esque progressive load"). The still is made of
tiles (`tiles.ts`, `sheet.ts`, `shot.ts`). One tile holds the whole town; each level nearer cuts every tile in four, to
40 pixels a metre. The whole one is drawn first and kept, so a town is never blank. While the view moves nothing is
drawn: what is there is scaled. When it has rested for 90 ms the tiles in view are drawn, sharper ones fading in over
the ones they replace. 72 tiles are kept. Names come with nearness: neighbourhoods first, then people.

**Inside a building** (`rooms.ts`). Click one full screen: the view comes closer and steeper, its roof lifts off, and its
rooms are there, furnished for what it is (beds, kitchens and a bench in a home; machines in a workshop; shelves in a
library). Whoever is in it has a place in it, at a bench or a desk before anywhere else, and the card says who is in and
what they are doing. For a citizen with a run at work the card says so instead. Close the card and the roof comes back.
Where a browser never answers the ask for full screen (the pane in Claude's own app does not), the town fills the window instead.

A city founded without a `work` is the one described in the rest of this page, seen from above.

## The forms

`city/forms.ts` turns one part, or one house lot, into the solids both drawings read. The forms are Frontier's (its
`docs/CITIES.md`): few shapes, large and calm, in pale mineral; the detail in the seams and the faces left empty; planted
roofs and still water; one small hot note, on few buildings. Each solid has a skin: wall with windows, plain, glass,
turf, pool, seam or hot. Seen from above (`draw.ts`) and stood beside (`scene3d.ts`), a building is the same solids. From
far off the small ones are left out, so a city on the grid costs what can be seen of it. A form keeps to its own width,
depth and height; the test builds every one.

## How it is drawn

`city/plan.ts` turns entries into houses, trees and lamps, the same every time. Three things read that plan: the still
picture (`draw.ts`, a 2D canvas painted a few milliseconds at a time while the grid is calm), what moves (`life.ts`, one
clock at 24 frames a second, only for cards on screen), and the 3D view (`scene3d.ts`, loaded when asked for and
disposed on the way out). So the grid holds no WebGL context for a city. What moves has a reason: a train needs a
railway out, a plane an air route, a crane a building under a day old. Reduced motion stops all of it.

## Trying it

Command bar, "Found a city", or "Found a town" and its work. Seat an agent on the grid's council, open the city, Settle it, Start the day.

Three model cities, laid out by Claude Opus 5.6, stand on `#/design` under City. To put them on a private grid that
spends nothing:

    node scripts/swarm-stage.mjs cities
    npx tsx scripts/raise-cities.mts <data folder>/cities/stage.json

`scripts/raise-towns.mts` does the same for six towns, one for each kind of work, with people in them.

## Limits

- No real model has run a day yet. Days were checked with the scripted stand-in.
- A town's speed was read once on one graphics card (2026-12-30, RTX 5080, the app's own browser pane): the first came up 3.7 s after its section, and turning it full screen held 30 frames a second, which may be the pane's own limit. Without a graphics card a town takes 10 to 20 seconds.
- What a citizen does in a room is where the town's clock has put it, not a record. Only "at work on this grid now" and the memory under it are.
- A town founded before 2026-12-30's roads has paths only, and no station; found it again to have them. No town has an airfield unless an agent builds one.
- On the same card, six towns came up on one grid in 4.8 s, and zooming in and out over them held a median of 60 frames a second with no blank frame; about 3 frames in 100 took longer than 34 ms, the worst 81 ms.
- Citizenship and memories belong to one grid. An agent settled on two grids is two citizens.
- A kept grid (`docs/grids/`) does not carry its cities' entries.
- A seat that runs in T3's own thread sits the day out, since a day can't count or stop it.
- A new kind of card: Foundation only, not Foundation Beta.

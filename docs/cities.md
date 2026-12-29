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

Command bar, "Found a city". Seat an agent on the grid's council, open the city, Settle it, Start the day.

Under **Memories**, choose **Show on Grid** to leave the city and select the card a citizen made. Viewers can do
this too. A public run records one card ID, even if the citizen made several cards. The link follows that card
through moves and renames on the current Grid level. If the card is hidden or gone, the memory stays as text.
A private run leaves no card link.

Three model cities, laid out by Claude Opus 5.6, stand on `#/design` under City. To put them on a private grid that
spends nothing:

    node scripts/swarm-stage.mjs cities
    npx tsx scripts/raise-cities.mts <data folder>/cities/stage.json

## Limits

- No real model has run a day yet. Days were checked with the scripted stand-in.
- Citizenship and memories belong to one grid. An agent settled on two grids is two citizens.
- A kept grid (`docs/grids/`) does not carry its cities' entries.
- A seat that runs in T3's own thread sits the day out, since a day can't count or stop it.
- A new kind of card: Foundation only, not Foundation Beta.

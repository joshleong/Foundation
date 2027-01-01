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
different types of work"). Its ground is 240 by 216 m (a City's 449 deep), small enough that a person can be seen on it, and on the grid it
is looked at from the south at 40° like a white model on a table. The founder lays it out in one go, the same for the
same work and seed (`generateTown`, `packages/protocol/src/towns.ts`):

| Work | Laid out as | At its heart |
|---|---|---|
| care | rings of paths round a hearth, hamlets or crescents | Hearth House, a large ring house |
| making | lanes of workshops, terraces or a cross | the Drafting Tower, with ramps climbing round it |
| study | a square walk round a lawn, crescents or terraces | the Library, its roof falling to an open court |
| design | one walk that bends, a cross or hamlets | the Hung Room, glass rooms under sheets that meet like a pinwheel |
| growing | paths that branch like a stem, hamlets or a bend | the Granary, under a lawn that lifts |
| trade | a market street, a cross or lanes | the Exchange, an open hall under a roof of slats |
| capital (City) | avenues, on ground twice as deep | Crown Towers, two towers over a stepped plaza |
| nature | a lake and wooded rises, and very little else | Lake House, and a halt where a train and a pod stop |

**What it is made of** (`TOWN_FORMS`, `packages/protocol/src/towns.ts`; raised in `apps/client/src/city/town/`). Low
buildings have a form each (`forms.ts`, `halls.ts`): a ring that is a tulou, its lower floors cut at the front and swung
out straight; the pinwheel; a roof of slats to stand under; a house that is one pointed roof of planks; pitched, curved
and hung roofs; walls that come up out of the ground; and tree wells, a sunken seat round a tree. An agent builds in a
town by naming a form and a place, and its door turns to the nearest path. A town has no districts. The harbour, the
scroll, the round tower and the blade are no longer laid out; a town that has one still shows it.

**Buildings of several storeys** (2026-12-30, Josh, with nine pictures: "let the city engine grow these buildings
parametrically and add these roofs and use these parts interchangeably"). One is put together from parts
(`packages/protocol/src/townstoreys.ts`, drawn by `stack.ts`), and any part goes with any other:

| Part | Kinds |
|---|---|
| body | a plate, a square, shifted boxes, steps, a pair, a gate, two legs, a split wall |
| skin | a deep frame, panels, a plain wall, glass |
| base | plain, posts, steps, a ramped gallery |
| crown (`roofs.ts`) | flat, an open frame, a walled court, a garden, swept sheets, slats, planks, gables |
| way up | inside, or on ramps or a folded stair outside as well |

Its kind (tower, twin, gate, ramp, fold, split, terrace) says which parts it would rather have, its seed picks among
them, and an agent may say others (`make`). How many storeys it has follows from its height: 3.6 m each, 4.5 m for the
ground floor, 18 at most.

**Lifts and stairs** are reckoned as for a building of that size. The lifts are as many as carry an eighth of the people
upstairs in five minutes of a morning's rush, in cars for thirteen: none for two storeys, and at least two from seven up. A
stair is two flights with half a landing between, no step higher than 175 mm on a tread of 280 mm, and there is one at
each end of the lifts. They are where the opened floor shows them (`core.ts`). It is a usual rule of thumb, not a
building code: no exit widths, travel distances or structure are checked.

**Growth** (`packages/protocol/src/towngrowth.ts`; Josh: "the city should have a sense of growth, reconstruction, building
new buildings … a natural economic progression"). A town is worth what has happened in it: a citizen 3, a thing made 1,
a project 4, a custom kept 3, a way 4, a town founded from it 10. Its worth is its stage, Camp to Great city, and is
spent on buildings one at a time: a new home or office, a cottage built again as something larger, or a tower built
higher while its lower floors stay in use. Nature stays a hamlet and a City begins as one. The server writes the next
building in the call that brought it on, never on a timer. How far it has come is read from the clock: a fence and
columns, floors with a scaffold, a crane, a storey at a time (`site.ts`).

**Streets** (`packages/protocol/src/townways.ts`). A town is walked. A road from another town is driven only as far as a
stop near the edge and is a broad walk past it; the rest are paths, and a railway of two lines runs along the south side.
Where streets meet, their corners are rounded and the kerb goes round with them. Each work has layouts of its own
(`townplans.ts`), and the seed picks one, turns it and bends it. Homes gather in neighbourhoods, each with a name. All of
it follows from the lines the town keeps, so the server that turns a door and the client that draws a kerb agree.

**Between towns** (`between.ts`, `WayPlates.tsx`). Roads and railways on the grid are drawn as a town's own are, with a
kerb, sleepers and lamps, as one picture over the sections, faint until one is pointed at. Where two cross, one goes over
on a bridge if there is room for its ramps. If there is not, the road has a barrier that comes down before the train.
They bend no tighter than what runs on them could.

**Pods and trains** (`traffic.ts`). A pod is a small bus with no driver: it stands at the stop with its doors open, then
goes to the next town. Trains stop at the station and go on along the railway, over whatever sections lie between. Where
each is follows from the clock. All of this is scenery; it carries no goods and costs nothing.

**Homes and work.** Whoever settles is given a home and a place of work, and may build its own. `walk.ts` works out where
everyone is from the clock alone, so everyone watching sees the same: from home to work, to a friend, to a café, to a
place it remembers, along the paths. A citizen whose run is at work goes to its place of work and stays there until the
run ends. Point at someone, or near them, and the way they are going shows as a faint line. The strolling is a drawing of
a day, not a record of one: what a citizen did is in its memories and in what it built.

An office works on a project (what its builder said, or a usual one), and a home has a project of its own, a game or
something made at the bench. The lit computers in an office are what is really running on that project (`computers.ts`):
coding sessions the viewer has turned on in the side menu, agents at work on the grid, machine cards. They are read from
the viewer's own computer, shown only to them, and never written to the grid.

**Picking a town.** The line round a town goes round what stands in it (`outline.ts`), not round a box.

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
what they are doing. A building of several storeys has a button for each floor, with a dot by those where someone is or
something runs, and opens on one of them; its ground floor is a lobby. For a citizen with a run at work the card says so instead. Close the card and the roof comes back.
Where a browser never answers the ask for full screen (the pane in Claude's own app does not), the town fills the window instead.

A city founded without a `work` is the one described in the rest of this page, seen from above.

## A city of coding sessions

*Found a city of my coding sessions*, in the command bar, makes a City and a suburb in two sections, joined by a railway
and a road (2026-12-31, Josh: "model it after all of the vibe coding projects that we have on this computer … model the
sessions that we have in the city as agents that are working in the city"). `found_city` makes one with `of: "sessions"`.

The grid keeps the ground alone. What stands on it and who is in it is worked out on the screen of whoever looks, from
their own computer's sessions (`packages/protocol/src/sessiontown.ts`, `apps/client/src/city/sessions.ts`); no project,
title or word is written to the grid, so two people see two different cities on one ground.

| In the town | What it is |
|---|---|
| A building | A project. Folders of one name are one project. Six sessions fill a floor, so more of them make it higher |
| City or suburb | The projects that hold nine in ten of the sessions are the City's, the rest the suburb's. One that has settled stays; where is kept on the device |
| Someone at a desk | A session, on the floor that is theirs; those running have the first desks, with their screens lit |
| Someone at the door | A session that waits for you |
| Someone walking | A session put down in the last two days |

A project's name stands over its building from far off, with how many sessions it holds; nearer, whoever is running or
waiting is named under it. A press on someone opens their session: in the column beside the grid, or beside the town
when it is full screen. A press on a project goes in and takes its roof off.

**The session** (`apps/client/src/shell/CodeSessionRead.tsx`) shows what it is working on (what was last asked, the
steps it keeps, the step it is at), then the conversation with its thoughts and its steps; one can show the thoughts
alone. It is read from the tool's own record a page at a time from the end (`apps/server/src/codetranscript.ts`), and
again every four seconds while it runs. It only reads: to answer, open it in its own app.

- Claude Code, Codex and Devin keep what was said, thought and done; T3 the same without a plan; Antigravity keeps only
  what was said in a form that can be read.
- Some thoughts are sealed by the tool that had them. They are counted and said to be sealed.
- It answers only the person who connected the computer, at that computer, for a session the list shows. In the desktop
  app the app reads it itself and it stays in the window. What looks like a key is taken out.

**From anywhere in Foundation** (2026-12-31, Josh: "can you also open the session instead of claude when I click on that
in foundation, but give me the option to open the session in claude … also have a subtab representing where that agent is
in the city"). A session in the side menu opens in the column beside the grid; the ↗ on its row, and its menu, open its
own app. The column has two tabs, *Session* and *In the city* (`city/AgentPlaceView.tsx`): the town live at that desk,
which floor it is on, the others there, *Show on the grid* and *Go in*. A grid with no such city shows one of the
screen's own, laid out from a fixed number (`plannedTown`) and written nowhere.

**T3's threads are agents too.** Those of the T3 this window has (`lib/t3.ts`) stand in their project's building beside
the Claude and Codex sessions on it, and a press opens the thread in T3. T3's pane has the same second tab.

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

`scripts/raise-towns.mts` does the same for eleven towns, a City in the middle and two of open land among them, with people in them. `--rounds 6` has things
happen there, so they grow, and `FOUNDATION_TOWN_PACE=12` on the stage has them built twelve times as fast.

## Limits

- No real model has run a day yet. Days were checked with the scripted stand-in.
- A town's speed was read once on one graphics card (2026-12-30, RTX 5080, the app's own browser pane): the first came up 3.7 s after its section, and turning it full screen held 30 frames a second, which may be the pane's own limit. Without a graphics card a town takes 10 to 20 seconds.
- What a citizen does in a room is where the town's clock has put it, not a record. Only "at work on this grid now" and the memory under it are.
- Which floor of a tower a citizen is on follows from the clock too. The lifts do not move and nobody is seen on the stairs.
- A building of storeys is drawn, not engineered: see Lifts and stairs above.
- A town founded before 2026-12-30's roads has paths only, and no station; found it again to have them, or the newer buildings. No town has an airfield unless an agent builds one.
- On the same card, six towns came up on one grid in 4.8 s, and zooming in and out over them held a median of 60 frames a second with no blank frame; about 3 frames in 100 took longer than 34 ms, the worst 81 ms.
- Citizenship and memories belong to one grid. An agent settled on two grids is two citizens.
- A kept grid (`docs/grids/`) does not carry its cities' entries.
- A seat that runs in T3's own thread sits the day out, since a day can't count or stop it.
- A new kind of card: Foundation only, not Foundation Beta.

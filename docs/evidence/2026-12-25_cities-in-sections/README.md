# Cities in their sections (2026-12-25)

Josh: "They don't have to be contained in cards, they can just live in the sections, I think more detail can be applied
to the buildings though, see the future cities we are building in Frontier".

Taken on a demo grid (`scripts/swarm-stage.mjs`, `scripts/raise-cities.mts`), in a headless browser on software drawing.
The pictures within a city are the 3D view alone.

- `grid-day`, `grid-night`: three cities on one section, their roads joined. The violet light is an agent at work.
- `meridian-from-above-*`, `meridian-within-*`, `ringwater-within-day`: the forms of `apps/client/src/city/forms.ts`.
- `theatre-*`: a drum with a park on it and a stepped frame behind.
- `picked`: what a city shows once it is picked (before the landmarks were raised again).

Painting Meridian (6,700 solids) from above, on a busy machine: 144 ms at 400 px wide, 310 ms at 1300, 545 ms at 2600,
in slices between frames. Not measured on a real GPU.

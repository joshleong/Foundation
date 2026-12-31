# Colour and pace

December 31, 2026 · Windows · a scratch server and made-up grids · Chromium and Edge

## What to look at

- `people-day`, `people-night`: a huddle's people in primary colours, eyes and hair black. `un-invite`: someone invited, pointed at; a press takes it back. `sign-in-group`, `portrait`: the same people at sign-in and in the avatar editor. `icon-sizes`: the mark at 16 to 256 px, and 16 and 32 px enlarged.
- `tab-day`, `tab-night`: the open grid's tab.
- `silhouettes-day`, `silhouettes-night`: a grid the moment it is asked for, with the frames held so it can be looked at.
- `ul-cards-day`, `ul-cards-night`, `ul-cards-and-model-day`: the rules and tests; in the last a rule is pointed at, and its light is on the line at the left. `ul-cards-at-60-*`: the same card on a grid at 60 %, where its rule and test cards used to be blank. The parts and the unit are invented.
- `energy-day`, `energy-night`: the light on a data line, stopped at 0.9 s, and the curve its head and tail run. `grid-arriving-day`, `grid-pointed-*`, `neuron-*`: the same on a grid and in the neuron view.

## Measured

On this computer (RTX 5080, a 165 Hz screen), the dev build, with other work running on it. Before is `main` at 5f05b4c1.

**Zooming** 13 % to 130 % and back, twice, in 5 s, Edge on the graphics card at 1720 × 1000 and 2× pixels. The second pass of each.

| Grid | | Frames a second | 95th percentile | 99th | Over 21 ms |
|---|---|---|---|---|---|
| 25 cards, 6 sections | before | 110 | 18.3 ms | 36.3 ms | 4.9 % |
| | after | 160 | 6.2 ms | 12.2 ms | 0.3 % |
| The UL grid, with its model | before | 110 | 18.3 ms | 30.4 ms | 4.7 % |
| | after | 161 | 6.2 ms | 12.1 ms | 0.1 % |

What it was spent on, from a trace: every name on the grid set in type again on every frame (an eased font size); every small card's canvas resized for each 6 % of zoom; three empty layers of cursors restyled on every frame; rules that only Foundation Beta uses naming every cell to look at again; and 1.2 s in ten asking for a font on a canvas that is on the page.

**Going to another grid**, headless without a graphics card, 160 ms added to each request to stand for a server elsewhere. From the press to its first cards (or their silhouettes), and to all of its cards.

| | First shown | All there |
|---|---|---|
| before, first time in this window | 0.50 to 0.92 s | the same |
| before, again | 0.48 to 0.62 s | the same |
| after, first time in this window | 0.12 to 0.26 s | 0.45 to 1.06 s |
| after, again | 0.11 to 0.15 s | 0.36 to 0.98 s |

The longest are the UL grid, whose model is set up without a graphics card here. A grid this device has no copy of still waits for the server.

**Reading a STEP file** holds the page up no longer: 0.32 to 0.41 s on the page's thread before, in a worker now. A 49-part assembly is drawn with 7,296 triangles where it had 2,788.

## Not checked

The installed app and its icon in Windows, WebKit (it is not installed here, so its checks could not start), Foundation Beta by eye, a real grid of the team's, a touch screen.

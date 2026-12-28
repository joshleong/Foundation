# A zoom repaints one small card a frame in the Mac's engine (2026-12-27)

Since cards are drawn from marks while they are small (2026-12-25), a zoom repaints their canvases on its way, one for
each 6 % it moves. Far out every card comes due in the same frame. The 4 ms allowed for it is counted in the script, and
WebKit draws a canvas after the script is done, so 14 to 30 canvases took 1 to 5 ms by that count and the frame 30 to 70.

Two changes, both in `apps/client/src/ink/surface.ts`:

- while the camera moves, WebKit repaints one card a frame, the one furthest out of date first. Chromium is as it was;
- the end of a zoom is counted in frames drawn (`lib/still.ts`), as the rest of the grid counts it. A stalled frame used
  to pass for the end, and every card was painted exactly in the middle of the zoom.

## Measured

`webkit-frames`, zooming out and in, headed at 2× on this Mac's GPU, before and after in turn. Limit: p95 of 25 ms. Other
work was running on the Mac throughout (load 20 to 108 on 16 cores).

| Pair | Before: p95, long frames | After: p95, long frames |
|---|---|---|
| 1 | 51 ms, 12.3 % | 30 ms, 5.9 % |
| 2 | 44 ms, 9.4 % | 29 ms, 5.7 % |
| 3 | 41 ms, 10.3 % | 25 ms, 4.8 % |
| 4 | 47 ms, 11.3 % | 25 ms, 4.3 % |
| 5 | spoiled by the other work (one frame of 47 s) | 24 ms, 4.9 % |
| 6 | 44 ms, 11.3 % | 25 ms, 4.8 % |

The zoom is within the limit in four of the six. At rest and panning the p95 is 18 to 19 ms, but for the pan far out in
pairs 5 and 6, 35 and 24 ms, with the Mac at its busiest (load 63 to 108): pair 5 misses the check on that. `frames.json`
is the last run after. The longest frame of a zoom is as it was, 165 to 188 ms: the board's
own repaint at a step (`2026-12-21_webkit-zoom/NOTES.md`).

Tried on the way, by a probe: no repainting at all while the camera moves was no quicker than one a frame; three a frame
read 26 to 27 ms; keeping a canvas's size between paints, skipping every other frame and waiting for 18 % instead of
6 % gave nothing more.

## What it costs

A card is softer for longer on the way. On `product-bom` (37 cards), the most a card was stretched over what it was painted
at was 1.7 and 2.1 times in two runs, where it was 1.2; in 25 to 27 of some 230 frames a card was over 1.5. The board itself is let
go to 2 (`camera.ts`, `RASTER_SOFT`). At rest each card has the screen's own pixels, as before.

## Held by

`far-detail.spec.ts`, "a zoom paints one small card a frame, and each is sharp once it rests": the code before painted 37
in one frame. Not run in the installed app.

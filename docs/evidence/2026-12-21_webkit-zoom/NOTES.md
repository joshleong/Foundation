# WebKit's zoom back under its limit (2026-12-21, plan *webkit-frames*)

`PERF_GPU=1 npm run e2e -w @foundation/client -- webkit-frames` missed on "zoom out and in", on main as well: p95
26–49 ms against 25. It had passed at 19–21 ms on 2026-12-07.

## What it was

Script and layout took 1–3 ms of a step; the rest was WebKit painting. Each part was hidden in turn, then each slow
frame was logged beside what the page changed in it.

| What | Cost | Now |
|---|---|---|
| Thirty wire chips were moved and scaled at every step, none of them seen (idle, at opacity 0). Each is a layer WebKit repaints | The ordinary slow frames: 39 and 23 a zoom with them, 9 and 11 with them hidden | A chip nobody sees stays where it was and is placed on the frame it shows (`AgentLayer.tsx`) |
| The bar's tools for a place left through Motion's `popLayout`, which puts a stylesheet into the page and takes it out: WebKit restyles the whole document for each | A frame of 90–118 ms at each swap, two a zoom | They leave by a class (`.tool-run-in.is-leaving`). Same places, sizes and bar width in both engines |
| Sections are marked far or near 160 ms after the camera stops. The board's repaint at a new step stalls for 120–200 ms, so the timer ran out inside the gesture | 60–115 ms on the next frame, two or three a zoom | Rest is counted in frames drawn (`lib/still.ts`), and a repaint marks the sections in its own frame (`farRepaint`) |

## Measured

An M4 Max, Playwright's WebKit, headed at 2×, old and new taking turns. The last three pairs, at a load of 7–17:

| Zoom out and in | p95 | Over 25 ms | Worst frame | fps |
|---|---|---|---|---|
| Before | 27, 26, 27 ms | 5.7, 5.7, 6.1 % | 195, 196, 196 ms | 50.6, 50.7, 50.7 |
| After | 19, 19, 19 ms | 4.0, 3.3, 4.1 % | 220, 234, 229 ms | 53.2, 52.9, 52.7 |

Three more runs after: 25, 19, 19 ms. Of the six, five pass whole; the first missed on the pan far out (27 ms, a 121 ms
frame) and the other five read 18–20 ms there. Earlier pairs at a load of 18–30 read 28–38 ms before; an almost final
version read 24–27 ms after, one of three over the limit.

**The worst frame is longer, by about 30 ms.** The repaint and the marking now share one frame. The frames over 60 ms add
up to 420–480 ms a zoom, where they were 630–930.

## Held by

`still.test.ts` (a stalled frame is not a rest), `nodes.spec.ts` (a chip hidden until its port is pointed at stands on
its wire at its size), and `raster-step`, `far-detail`, `flows`, `section-modes`, `bottom-bar` as they were.
`bottom-bar.spec.ts:312` fails on the change log's release list, with or without this.

## Left

The board's repaint at a step, 120–230 ms three times a zoom; character cards filling in as they come into view, about
30 ms each; one marking as the zoom ends. Not run in the installed app, and not on an idle machine.

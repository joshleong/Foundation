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

**The worst frame is the repaint itself, and it is no shorter.** The check's own runs read it about 30 ms longer after, and
this page first said why: the repaint and the marking share a frame. Measured again, that is not so. Eight zooms each, a
fresh page for every one, code before and after taking turns (load 13–22):

| | Worst frame, median (range) | Frames over 60 ms, a zoom |
|---|---|---|
| Before | 209 ms (129–285) | 796–1,389 ms |
| After | 210 ms (171–284) | 519–781 ms |

Four zooms of each way to split it:

| Tried | Worst frame | p95 |
|---|---|---|
| As built: marks in the repaint's frame | 214–235 ms | 19–25 ms |
| Words to bars in that frame, name sizes at rest | 202–253 ms | 23–27 ms |
| Name sizes two frames later | 215–266 ms | 21–26 ms |
| Every mark at rest | 220–743 ms | 23–35 ms |
| Hidden wire chips moved as before | 185–235 ms | 25–35 ms |
| One repaint, straight to a quarter size | 169–356 ms | 25–35 ms |
| The repaint kept for when the zoom rests | 122–1,329 ms | 38–66 ms |

None shortens it and keeps the 25 ms, so it stays as built.

## After main's zoom fade (2026-12-24)

Main's zoom fade and this were joined on 2026-12-24: a section is no longer marked in the repaint's own frame, since its words would jump there instead of fading. Zooming out and in then read p95 31 and 28 ms (main 31 and 31, limit 25), so the check misses again on both. With the marking put back it read 23 and 28: left out. The other two changes and the count of drawn frames stay.

## Held by

`still.test.ts` (a stalled frame is not a rest), `nodes.spec.ts` (a chip hidden until its port is pointed at stands on
its wire at its size), and `raster-step`, `far-detail`, `flows`, `section-modes`, `bottom-bar` as they were.
`bottom-bar.spec.ts:312` fails on the change log's release list, with or without this.

## Left

The board's repaint at a step, 120–280 ms three times a zoom (60–80 ms of it is layout, the rest paint). It is one CSS
`zoom` on the whole board, so it is all or nothing. The larger idea, not built and for a person to decide: give each
section its own step and change them a few at a time, the ones nearest the middle first, so the same work is spread over
several frames. It touches every place that turns a point on the screen into one on the board. Also left: character cards filling in as they come into view, about
30 ms each; one marking as the zoom ends. Not run in the installed app, and not on an idle machine.

# The board takes its step in one frame, and its sections after it (2026-12-28)

Drawn small, the board is painted small in the Mac's engine: a CSS `zoom` at a step of ½, ¼ or ⅛ (`camera.ts`
`rasterStep`). WebKit laid out and painted every card in the frame the step fell in, up to three times in a zoom. That
frame was what was left of the pause in zooming (`2026-12-21_webkit-zoom/`, `2026-12-27_webkit-zoom-marks/`).

Each section's body now hangs from a stand (`SectionView` `.section-stand`, `lib/boardStep.ts`). As the board steps, the
stand takes the opposite zoom and a scale to match, so its cards keep the size they are painted at and are neither laid
out nor painted. Once the camera rests the stands let go, one a frame, the nearest the middle of the window first. While it
moves only a section on the screen, drawn at more than twice what it is painted at, lets go. WebKit alone has stands, and
not Foundation Beta.

## Measured

The zoom of `webkit-frames` (out and in, a seeded studio of ten sections), headed at 2× on this Mac's GPU, seven pairs on
one page, before and after in turn. Load 15 to 23 on 16 cores.

| Pair | Before: longest, p95, fps | After: longest, p95, fps |
|---|---|---|
| 1 | 209 ms, 23, 53.4 | 99 ms, 27, 56.0 |
| 2 | 187 ms, 21, 54.0 | 76 ms, 21, 56.9 |
| 3 | 169 ms, 27, 53.3 | 92 ms, 20, 56.0 |
| 4 | 184 ms, 25, 53.6 | 88 ms, 24, 56.3 |
| 5 | 195 ms, 26, 53.2 | 85 ms, 25, 55.7 |
| 6 | 172 ms, 19, 53.9 | 84 ms, 25, 56.0 |
| 7 | 177 ms, 20, 53.7 | 89 ms, 25, 56.7 |

The longest frame is about half. The p95 is in the same range. The whole check run on its own in turn, twice each: longest
frame of the zoom 146 and 163 ms before, 76 and 88 after. `frames.json` is a later run of the whole check, after, with the
Mac busier: its longest is 102 ms, and its zoom's p95 of 34 misses the limit of 25.

What is left in the step is the board's own: the sections' edges, heads and wires laid out again.

## What it costs

The sections are painted after the zoom instead of in it. The largest (1,277 nodes) takes a frame of 60 to 120 ms, about a
fifth of a second after the camera rests. A pan begun at that moment can meet it: in the pan with the board fitted the
longest frame was 41 and 48 ms before, 70 and 79 after.

## Notes kept changing their lines

Comparing pictures before and after turned up a fault that was there already. `text-wrap: pretty` breaks a paragraph
differently at each size WebKit paints it at: on `product-bom` a note of 4 lines had 6 with the board painted at ¼, and one
kept another wrap at the same zoom, by the way it had come. On the studio 30 of 87 texts broke anew at ½. Running text on
the board now wraps plainly there (`App.css`, `.section-stand`): none at ½; far out a few long notes still turn by one
line, since a letter's width is rounded at 3 px. Titles keep `balance`, which held still. Beta has no stands and still has
this.

## Tried on the way

- The opposite zoom on the section itself: its layer is painted again, 150 to 190 ms.
- The stand inside the body's rounded clip, around the cards alone: about 140 ms of painting stayed, 194 in all.
- A stand with no `transform` at rest: WebKit painted all of it as it took one, 190 to 201 ms; with `scale(1)` written at
  rest, 82 to 95.
- Letting go one a frame while the camera moves: the p95 went from 22 to 31 ms.

## Held by

`raster-step.spec.ts`: "as the board steps, each section's cards hold where they stand, take a press, and let go once it
rests" and "a note keeps its lines as the board steps". Both fail on the code before.

Looked at in WebKit at 2×, day and night: the board fitted, a section at 50 and 80 %, its menu open, its flow, and 30 %.
With the wrap made equal, before and after differ by no more than anti-aliasing. Used in WebKit: a card picked up while six
sections were held follows the hand, lands in the same cell and undoes, as before. Not run in the installed app.

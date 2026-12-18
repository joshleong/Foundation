# WebKit frames on the Mac: the board painted small when drawn small (2026-12-07, plan *webkit-frames*)

`apps/client/e2e/webkit-frames.spec.ts` on a Mac (Apple silicon, macOS 26, Playwright WebKit 27.2), headed at 2×,
1440 × 900: a Character studio seeded with 11 characters, 12 inspiration pictures and the set's pipeline.

```sh
PERF_GPU=1 npm run e2e -w @foundation/client -- webkit-frames
```

**It passes now, four runs of four** (the three below, and once more after the step was kept to WebKit: zoom 53 · 19 ms · 3.7 %, pan board-fitted 59 · 18 ms · 2 %). fps · p95 frame · frames over 25 ms · worst frame:

| measure | before (`base/`) | run 1 | run 2 | run 3 |
|---|---|---|---|---|
| at rest | 60 · 18 ms · 0 % · 18 | 60 · 18 · 0 % · 19 | 60 · 18 · 0 % · 19 | 60 · 17 · 0 % · 19 |
| pan at the opening zoom | 59 · 18 · 0.3 % · 48 | 60 · 18 · 0.3 % · 42 | 60 · 18 · 0.3 % · 40 | 60 · 18 · 0.3 % · 41 |
| **zoom out and in** | **47 · 54 · 10.6 % · 103** | 53 · 20 · 3.3 % · 239 | 53 · 21 · 4.5 % · 163 | 54 · 19 · 3.7 % · 230 |
| pan after the zoom | 60 · 18 · 0.3 % · 34 | 60 · 18 · 0.3 % · 32 | 60 · 18 · 0.3 % · 29 | 60 · 18 · 0.3 % · 27 |
| **pan, board fitted** | **50 · 60 · 10.6 % · 112** | 59 · 18 · 2 % · 60 | 60 · 18 · 2 % · 58 | 59 · 18 · 2.3 % · 65 |

**On origin's `main` of the evening of 2026-12-07** (91 commits on, the phone layout and T3 0.1.14; this work rebased
onto it): without the change it fails as before (`origin-base/`: zoom p95 38 ms, pan board-fitted 46 ms, 10.3 %
long); with it, pan board-fitted p95 18–19 ms and zoom 22–24 ms (`rebased/`), five passes in eight runs. The three
failures were each one stalled window, not slow painting: single frames of 2.9 s and 13 s with the median still
17 ms, while another project's Rust build held this Mac's load average at 15–40. Not yet run on a quiet machine.

## What it was

Not the wires and not the cards, the two remedies the card named. Measured with `scripts/probe.spec.ts` (the same
studio, one thing changed per fresh page):

- Only the **first** pan over the fitted board was slow; the same pan again held 60. Zooming was slow in a burst
  of about 24 frames, not throughout. No DOM changed in those frames: the time was WebKit painting.
- Hiding the wires, the cards, the sections' contents, pictures, text, borders or shadows from the start left the
  slow frames where they were (p95 50–66 ms). Hiding the sections themselves gave p95 23–26 ms; an empty board, 18.
- **Painting the board at a quarter size (`zoom: 0.25` on `.world`) held 60** (p95 18–19 ms) with everything shown.

A layer that is scaled down by a transform is still painted at its full size. Fitted at 18 % on a 2× screen the
studio's sections are about thirty times the pixels that reach the screen, and WebKit paints them tile by tile as
they first come into view. Headless at 1× (a quarter of the pixels) had always held 60.

## What was built

The board's zoom is split in two (`state/camera.ts rasterStep`, `GridViewport.tsx paintCamera`): CSS `zoom` on
`.world` at a step of 1, ½, ¼ or ⅛, which is the size it is painted at, and the transform's scale for the rest.
At 50 % and above the step is 1 and nothing differs from before. It falls a step once the zoom is under 45 % of
it; zooming in it rises when the camera rests (or at once past twice the step), so a gesture keeps its frames and
the board is soft for a moment and then sharpens. Both engines keep `offsetWidth`, `clientWidth` and
`ResizeObserver` sizes unchanged under `zoom` (checked in WebKit 27.2 and Chromium 156), so nothing that measures a
card saw a change.

**WebKit only** (`camera.ts paintsScaledLayersInFull`). Chromium already paints a scaled-down layer at the size
it's shown, and a step there cost an 80 ms frame in a pinch for nothing, so it never takes one: `frames.spec.ts`
on this Mac's Chrome 158 (`PERF_CHANNEL=chrome`; `chrome/frames.json`) reads the same with the change as without
(pinch zoom p95 17–19 ms, 0 frames over).

`e2e/raster-step.spec.ts` holds that nothing moves for it: fitted at 18 % (step ¼), 137 sections, cards, ports and
pipeline nodes sit within 0.37 px of where they are painted in full, and a press lands on the section under it.
`test/raster-step.test.ts` (6) holds the step's rule.

## What is left

- **A step is one long frame**: 160–240 ms on this studio, once as the zoom passes 45 % going out (the worst frame
  in the zoom row above). The measure passes because it is one frame; it is still felt. Zooming averages 53 fps.
- **Words wrap a little differently in WebKit below 45 %**: about one line in ten more (compare the note at the
  top left of `base/studio-far-night.png` and `run3/studio-far-night.png`). Chromium wraps the same at every step.
  Nothing saves a measured height, so the board is as it was when zoomed back in.
- **`frames.spec.ts` framing glides fail in Chrome on this Mac, with or without the change** (0, ⇧1, F: p95 33 ms,
  8–10 % of frames over). Five other checks that failed here either way were stale and are put right (SPEC §7):
  `pointer`, `section-crew`, `sub-grid`, `crew` and `look`. `panel-dock.spec.ts`, docking to a side, and
  `pointer.spec.ts`, Ctrl-wheel always zooms, each failed once in a long run and passed alone and in their files.
- Not run in the installed Mac app (WKWebView, the production build); day was not looked at (the spec runs night).

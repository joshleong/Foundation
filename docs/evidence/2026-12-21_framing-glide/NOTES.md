# Framing glides hold 60 fps again (2026-12-21)

`PERF_GPU=1 npm run e2e -w @foundation/client -- frames` failed on one surface, on main as on this branch: the glide
between a section and the whole grid (0, ⇧1, F). Kept runs put it at a p95 of 16.8 ms through November and at the
edge in December (16.8 or 33.3 ms, 3.7–8.3 % of frames over). The variable below came on 2026-12-18; what tipped the
earlier runs was not looked for.

**Cause.** A section drawn small says how much larger its names are drawn, in steps (`lib/farDetail.ts`). The step was
an inherited variable written on the section, so each one restyled everything on its cards. A trace of F on the check's
board (10 sections, 180 notes, 20 frames): six frames of 28–42 ms, 20–24 ms of each a style
recalculation of some 6,200 elements.

**Change.** The step is a mark (`data-far-k`, `data-far-hk`) and `far-detail.css` sets its number on the names alone.
Nothing is drawn differently.

Glides alone, three rounds of 0, ⇧1, F, 0 a run, old and new taking turns on an M4 Max with other work on it (load 24–43):

| | Frames over budget | p95 of the glides that zoom |
|---|---|---|
| Before, two runs | 36 of 592, 36 of 597 | 33–35 ms |
| After, two runs | 8 of 636, 11 of 635 | 18–19 ms, one of 33 |

The whole check, before (four runs, two on main's client files): p95 33.3–33.4 ms, 8.5–10.3 % over, failing. After
(one run, `frames.json`): 18.6 ms, 3.3 % over, every surface inside its budget.

**Held by** `far-detail.test.ts` (each step has its number, and never on the section) and `far-detail.spec.ts` (a
table's and a panel's name at its section's step, Chromium and WebKit, day and night).

**Open.** `webkit-frames` misses on "zoom out and in", on main as here: p95 31–49 ms against 25 in five runs, two of
them on main's client files. This change does not move it (40 and 33 ms after). Not run on a quiet machine.

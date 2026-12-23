# An improvement pass, 2026-12-17

Four cards from the top of Next, picked by what a person loses: a wrong result, a broken delivery, motion that
ignores a setting, words that cover each other. All checked on a stage (`scripts/swarm-stage.mjs`, its own server,
client and data outside the repository; it spends nothing).

## SUMPRODUCT with comparisons

`=SUMPRODUCT((Parts!D2:D5="open")*(Parts!B2:B5))` gave #VALUE and now gives 12. An argument of SUMPRODUCT is read as a
list element by element; one function holds what each operator means, for one value and for a list. Unit test:
`apps/client/test/formula.test.ts` (failed with #VALUE before the change).

## A node's value reaching its note

Not broken on today's main: the fix of 2026-12-10 covered what the swarms met. Over the stage's HTTP tools, as an
agent bearer: table → count → note wrote `3`, count → template → note wrote `3 orders` (within 600 ms), and a reset kept
`3`. A new server test does the same through the tools alone (`apps/server/test/nodes.test.ts`).

## Reduced motion stops every loop

Chromium with `reducedMotion: "reduce"`, animations still running and looping 4 s after load:

| Page | Old rule | New rule | Reduced motion off |
|---|---|---|---|
| `#/design` | 169 looping | 0 | 298 looping |
| factory-line grid | 0 | 0 | 2 (the Shiba dot) |

The old rule squeezed every loop to 1 ms a turn, so the 169 flickered. Unit test: `apps/client/test/usability.test.ts`.

## Wire chips never lie on each other

`docs/grids/factory-line.grid.json`, fitted (13 %), 1280 × 800, chips whose pill boxes intersect:

| | Before | After |
|---|---|---|
| Day | 3 pairs (8 chips with words) | 0 (6 with words, 2 folded to their dot) |
| Night | 3 pairs | 0 |

At 100 % and between: 0 after. The before pictures are the same frame with the folds taken off, which is what main
draws. Pointing at a folded chip's wire shows its tip. Pictures: `chips-fit-{before,after}-{day,night}.png` (the
orange "Stage" tag is the capturing browser's own pointer). Not done: a chip over a section's name or a table's
cells.

# The geometry check and the layer tokens (plan: design-geometry-check, #366)

2026-12-17, on a MacBook (macOS, Chromium headless through Playwright, the suite's own server and data).

## What was run

`npm run e2e -w @foundation/client -- geometry.spec` (4 passed, 4.9 min):

- `#/design`, the whole page read a window at a time, at 1440 and at 720 px wide: no control cut, off the window or covered.
- The starter grid with the side pane and the right pane open at 260, 400 and 560 px, at 100 % and zoomed out three steps: none.

`node --test --import tsx test/layers.test.ts` in `apps/client` (4 passed): 39 tokens ascending, each used; six numbers of 35 or more stay, inside the zoomed world, each with its reason; 199 local numbers (201 after main of 2026-12-18 was merged in: two new ones in its zoomed-out drawing).

`npm test` and `npm run typecheck` at the root.

## What the check found on its first runs

| Found | What it was |
|---|---|
| The card-menu specimen's eight rows "outside the window" by 46,000 px | Real. `.cardmenu-demo-menu { position: static }` lost to `.context-menu { position: fixed }` (same weight, later in the sheet), so the menu was fixed far below the window. `card-menu-specimen-before.png` shows the section without it, `card-menu-specimen-after.png` with it. |
| 151 controls "covered" by a chapter heading | The check's own error: a heading that sticks to the top of a pane that scrolls. It now passes those. |
| Section heads "clipped" by the grid's edge | The check's own error: the paper pans. |
| Links "covered" by their own paragraph | The check's own error: a wrapped link has no ink at the middle of its box. It reads the first line. |
| ChatForm's composer "covered" by the thread's at 720 px | By design (a thread opens over a narrow conversation). Named to the check as a sheet. |
| The council's thoughts "clipped" | Not settled: the specimen is placed from a WebGL scene that neither the headless browser nor this session's browser pane drew. Not read; SPEC §7. |

## Not checked

WebKit, the packaged desktop app, day theme (geometry does not change with the theme), Foundation Beta (no code of its line changed; the stylesheets are shared).

## After main of 2026-12-18 was merged in

Main had landed its own side-pane glass (#411) and its own fix for the Vision test, so this branch's earlier versions of both were dropped in the merge and main's kept. `geometry.spec` on the merged tree: 4 passed (4.6 min). One new report, the CAD view's gizmo ("Look from −X" under "Look from −Y"), is a solid figure seen from the camera and is not read.

## After main of 2026-12-19 was merged in

Another session had taken the same card on main and landed its own `--z-*` tokens, its own `layers.test.ts` and `navigator-geometry.spec.ts`. This branch's token list and layer test were dropped for main's. What this branch had named and main had left as numbers now uses main's names where one fits (`--z-pane`, `--z-page`, `--z-presentation`, `--z-login`) and fourteen added ones otherwise. Main's test passes with its ceilings lowered from 211 raw declarations and 37 distinct values to 174 and 21. The card's column on the board is left as main has it (Doing): the other session owns it.

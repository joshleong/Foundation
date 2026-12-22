# The design page sweep (with plan card design-geometry-check, #366)

2026-12-17 to 2026-12-19, on a MacBook (macOS, Chromium headless through Playwright, the suite's own server and data).

`npm run e2e -w @foundation/client -- design-sweep` reads every visible control on `#/design`, the whole page a window at a time, at 1440 and at 720 px wide, and fails when one is cut by a container that does not scroll, lies past the window, or has something else on top at its centre.

## What it found

| Found | What it was |
|---|---|
| The card-menu specimen's eight rows "outside the window" by 46,000 px | Real. `.cardmenu-demo-menu { position: static }` lost to `.context-menu { position: fixed }` (same weight, later in the sheet), so the menu was fixed far below the window. `card-menu-specimen-before.png` shows the section without it, `card-menu-specimen-after.png` with it. |
| 151 controls "covered" by a chapter heading | The sweep's own error: a heading that sticks to the top of a pane that scrolls. It now passes those. |
| Links "covered" by their own paragraph | The sweep's own error: a wrapped link has no ink at the middle of its box. It reads the first line. |
| ChatForm's composer "covered" by the thread's at 720 px | By design (a thread opens over a narrow conversation). Named to the sweep as a sheet. |
| The CAD gizmo's "Look from −X" under "Look from −Y" | A solid figure seen from the camera. Not read. |
| The council's thoughts "clipped" | Not settled: the specimen is placed from a WebGL scene that neither the headless browser nor this session's browser pane drew. Not read. |

## How it sits beside main's check

While this was in review, another session landed the card on main: the `--z-*` tokens, `layers.test.ts`, `control-geometry.ts` and `geometry.spec.ts`, which hold named surfaces and boards to their own boxes at 260, 400 and 560 px. This branch's tokens, layer test and board check were dropped for those. What is kept is what main did not have: the sweep of the whole design page, and the specimen it found.

## Not checked

WebKit, the packaged desktop app, day theme (geometry does not change with the theme).

## Run on main at f718cb11 plus this change

`design-sweep` 3 passed, `geometry.spec` 5 passed, `navigator-geometry` 1 passed (4.9 min together); typecheck and the client's 894 tests.

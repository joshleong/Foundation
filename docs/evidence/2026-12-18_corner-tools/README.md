# Corner tools · 18 December 2026

Checked at 1280 × 720 in the in-app browser. The local scratch grid contained a fan assembly note, a six-row parts table, two bundled starter images and a generated STL collar. The grid used its own data directory and server. No customer data was involved.

## What was checked

| Surface | Observation |
| --- | --- |
| Design page, day and night | The resting table has no pill. Its selected counterpart shows three controls clear of the last checkbox. The side and corner resize examples show a translucent pale blue band. |
| Note | Moving the pointer across the text left the tools hidden. Clicking the text revealed Formatting, Full screen and More. More included the background and Markdown actions. The formatting overflow opened and dismissed with Escape. |
| Resizing | Dragging the lower-right handle of a note hid the controls and showed the blue edge. On release the edge disappeared and the controls returned. A resized table also kept the handle accessible. |
| Sheet | Formatting a cell in bold changed its appearance in the full sheet. The overflow included alignment, wrap, border and clear. |
| Media | Selecting a picture exposed two actions. Dragging the second picture onto the first formed a stack. Pressing the count changed 2/2 to 1/2 and changed the visible image. |
| CAD | The tool row shared a line on a wide model and moved below a narrow one. At overview zoom the first two actions initially clipped. After the alignment correction Cut was visible and changed the displayed part. |
| Expanded views | The note showed a horizontal writing ribbon. The sheet placed the formatting ribbon above its formula bar. With native full screen unavailable, the CAD model filled the window. Shaded changed the rendering. Escape and Back to the grid both restored focus to Expand. |

## Measurements

At overview zoom, the note and table pills each measured 83.1 × 32 screen pixels, with 6.8 pixels crossing into the face. The stack pill measured 85.1 × 32 with the same overlap. On the widened note the formatting row was 259.6 × 32 next to an 82.8 × 32 pill. At closer zoom the model pill measured 108.8 × 42 with 9.3 pixels overlapping the model and 26.1 pixels to the right edge.

## Repeatable checks

- Open `#/design/cards` and compare the resting, selected and resizing specimens in each theme.
- Run `npm run e2e -w @foundation/client -- corner-tools.spec.ts` for day and night screenshots and the embedded full screen cases. The spec checks hit targets as well as box positions.
- The 127 client test files were run in separate Node processes with in-process test execution, a TypeScript loader and file-backed Git output. 883 passed and two were skipped. The 29 focused checks passed again after the last edits. Workspace type checking, strict checking of the changed browser specs, plan validation and the security scan passed. Playwright discovered 108 tests in 22 affected specs.
- Windows denied worker creation with `spawn EPERM` in the standard test and Playwright runners. The server suite and frame-rate checks are incomplete. The observations above came from the live browser. The desktop package was not exercised.

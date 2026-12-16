# Moving across the Grid with live apps

The 95th percentile for dragging a card fell from 49.9 ms to 16.7 ms. Keyboard framing fell from 83.1 ms to 16.7–16.8 ms. All three changes limit how much of the Grid Edge has to restyle. The app keeps live pages mounted as before.

## Measuring a frame

On Windows, headed Edge 159 on an RTX 5080 drew a 1440 × 900 viewport at 2×. The existing [frames check](../../../apps/client/e2e/frames.spec.ts) builds ten sections with 180 notes and 20 app panels in total. Each admitted app draws a canvas. A mouse takes a note by its grip and moves it 120 times. The check confirms the note moves. Framing exercises 0, Shift+1, F and 0. Both the board and its contents are test fixtures.

With `PERF_GPU=1` and `E2E_BUILD=1`, run `npm run e2e -w @foundation/client -- '[\\/]frames[.]spec[.]ts$'` from the repository root. For the development run omit `E2E_BUILD`. Set `PERF_OUT` to a new directory for each run. [Frame times](frames.csv) are from the stock check without tracing. One row per gesture gives the frame count, times in ms, percentage over budget and the wind animation rate when present. The budget is p95 ≤ 20.83 ms and at most 5% over. Initial board loading is reported separately by the test and excluded from its assertions.

| Production build | Card drag p95 | Drag over budget | Framing p95 | Framing over budget | Live app pan p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Prior, 32b51bb1 | 49.9 | 5.7% | 83.1 | 8.6% | 33.3 |
| Baseline, 5756aea3 | 49.9 | 5.6% | 83.1 | 8.9% | 16.7 |
| Machine page class | 16.8 | 3.1% | 16.7 | 1.4% | 33.3 |
| Machine and timeline classes | 16.8 | 2.8% | 16.7 | 0.9% | 33.3 |
| Both and a local drag cursor, run A | 16.7 | 1.5% | 16.7 | 0.5% | 33.3 |
| Both and a local drag cursor, run B | 16.7 | 1.3% | 16.8 | 1.4% | 33.3 |
| Restored 5756aea3 control | 66.6 | 6.3% | 66.6 | 7.6% | 16.7 |

## What changed

The machine window has its own HTML entry. Asking the root of every page whether it contained a machine made unrelated Grid changes expensive. During dragging and framing, Edge attributed repeated root invalidations to the narrow timeline rule for a moment containing a replay, even with the timeline closed. The machine page now identifies itself at entry. The moment uses its existing replay predicate to mark the list. Finally, a carried card already captures the pointer. Its grabbing cursor can stay on that card as it crosses section boundaries. A collection tile and a picture carried from a table cell still use window listeners.

[Trace counts](traces.csv) come from separate development runs of the two gestures with Chromium timeline invalidation tracking. Each row counts layout tree updates over 3 ms, how many of those touched more than 9,000 elements, the largest element count and the number of HTML subtree invalidations. With all three changes the large updates went from 19 to zero during dragging and from nine to zero during framing. Peak element counts fell from 11,670 to 1,152 and from 11,571 to 487. Both data sets were loaded into SQLite and compared by gesture. Raw traces contain local paths and stay out of the repository.

## What remains

The 60 Hz check still fails. Both final builds exceeded budget on panning across live apps. The development run also missed on sign-in arrival (33.2 ms, 5.1% over). Individual drags still hit 199.8 ms. The drop in p95 does not remove every hitch.

A separate diagnostic repeated the live pan twice per build, with five loaded frames each time and the same camera transform. Both 5756aea3 and the changed client gave 33.3 ms p95 on both passes. The percentages over budget were 30.5% and 24.8% before, 30.5% and 26.5% after. Hiding all app frames in an isolated test brought the pan back to 16.7 ms. Suppressing only off-screen frames, changing layer hints and removing backdrop filters did not reliably help. Keep the apps visible pending a reliable way to improve that pan without breaking input or losing state.

The 28 browser checks passed for the standalone machine page, section modes, timeline replay, channel filters, collections and table cell pictures. They cover pointer capture, the cursor on the captured handle, the landing in a second section, cleanup on release and mixed messages and Huddles on a 368 px timeline. [Day](timeline-narrow-light.png) and [night](timeline-narrow-dark.png) show the inline replay on the design floor. No live account, camera, microphone or real machine was used. Mac rendering, native cursor appearance and video call performance remain separate checks.

# Panning a Grid during a call

The clearest improvement was the first frame after rest. With a shared screen, the median first interval fell from 66.6 to 33.3 ms. Across the two scripted workloads, intervals over 34 ms fell from 18 to 6 out of 1,200. Some long intervals remain. These are page animation timings on one machine.

## Five alternating pairs

[Raw samples](pan.json) compare the original production build at `0445ef44` with the pan changes, before the last lobby, playback and test refinements. Each pair used fresh Edge launches on the same 60 Hz display and RTX 5080. The client rendered at 1440 × 900 CSS pixels and 2× density. Each run used two local browser contexts, 10 areas with 20 notes each, a meeting and its linked transcript.

Both participants sent synthetic 640 × 360 camera patterns through WebRTC. The second participant then shared a synthetic 1280 × 720 screen. WebRTC negotiates receive resolution. No device capture, paid service or company data was used.

Each script dispatched one diagonal wheel event per animation frame for 120 frames. The Grid moved 300 CSS pixels horizontally and back twice. Each row shows medians across five runs except the slow frame count, which sums all five. Style time measures the change in Chromium's `RecalcStyleDuration` over the whole gesture. Frame times come from `requestAnimationFrame`.

| Workload | Build | First interval | p95 | Average fps | Style time | Over 34 ms |
|---|---|---:|---:|---:|---:|---:|
| Two cameras | Original | 66.5 ms | 33.4 ms | 30.0 | 89 ms | 6 / 600 |
| Two cameras | Changed | 33.2 ms | 33.4 ms | 30.0 | 39 ms | 1 / 600 |
| Cameras and share | Original | 66.6 ms | 33.4 ms | 29.1 | 90 ms | 12 / 600 |
| Cameras and share | Changed | 33.3 ms | 33.4 ms | 29.8 | 18 ms | 5 / 600 |

The first interval with sharing ranged from 33.3 to 99.8 ms before and 33.2 to 33.3 ms after. The slowest interval anywhere in the changed sharing runs was 100 ms. Steady scripted throughput changed little. A single layer now catches the wheel over the moving board. Previously, changing pointer handling on every descendant made the browser recalculate styles across the Grid.

## Wheel and drag through Edge

During screen sharing, Playwright also sent input through the browser. The wheel and middle-button drag used 120 inputs each. Edge scheduled frames differently under browser input, so these results stand apart from the fixed workload above. They measure page animation, not the number of distinct camera frames or the end-to-end latency of a physical trackpad.

| Input on changed build | Average fps | p95 | Longest |
|---|---:|---:|---:|
| Wheel | 59.6 | 16.8 ms | 33.3 ms |
| Middle drag | 58.2 | 16.8 ms | 49.9 ms |
| Wheel, repeat | 59.6 | 16.7 ms | 33.3 ms |
| Middle drag, repeat | 58.7 | 16.8 ms | 49.9 ms |
| Wheel, with latest meeting controls | 59.4 | 16.8 ms | 33.3 ms |
| Middle drag, with latest meeting controls | 58.7 | 16.8 ms | 33.3 ms |

After updating the base to `5af2e6ba`, the production run passed eight checks across meetings, playback, docking, wheel handling and card interaction. The optional Rust/Postgres integration was skipped. The new meeting test passed the 34 ms p95 limit. The fixed workload measured 34.5 fps with cameras and 29.8 fps with sharing. Its longest sharing interval was 66.4 ms.

## Broader GPU check

The existing 60 fps test missed budget on both builds. This separate board contains 180 notes and 20 embedded apps with animated canvases. In the [original run](baseline/frames.json), ordinary pan peaked at 116.6 ms, with 101 ms in one wheel handler. In the [first changed run](frames/frames.json) and [repeat](repeat/frames.json), it peaked at 19.4 and 16.9 ms. Drag and framing missed budget across all three runs. Opening panes missed in the original and first changed runs. Panning over live apps had a p95 of 16.8 ms originally and 33.3 ms in both changed runs.

To check that difference, I alternated the two pointer rules on the same loaded page, leaving the rest of the changed build fixed. Four animated iframes were mounted. Each of eight passes used 120 browser wheel inputs of 18 px, reversing halfway. With the old rule, 162 of 1,323 intervals exceeded the 20.8 ms budget. With the new rule, 169 of 1,299 did. Median style time fell from 75.5 to 20.5 ms per pass. Both had a median p95 of 33.3 ms. This leaves the embedded app slowdown unresolved.

## What the browser checks

- The second user sees live video before joining. The desktop link appears on supported browser platforms and disappears after joining.
- With the Grid moving, the pointer hits the mask. After settling, the same position hits the stage again.
- Panning away removes the three large video elements. The old share element releases its stream, the call pill's audio clock advances and **Back to the huddle** restores all three videos with the same remote share track. Capture settings do not change.
- The linked team room uses a local stand-in. Its iframe loads once, stays aligned within a CSS pixel as the Grid moves, floats at the edge and docks again. This tests layout and iframe lifetime. It does not measure the hosted team's media workload.

## Visual checks

The existing design specimens were checked in day and night at 260, 400 and 560 px. Compare the [original lobby](before/lobby-light-400.png) with the [new lobby](lobby-light-400.png), [narrow night lobby](lobby-dark-260.png), [narrow team room](team-light-260.png), [team room at 400 px](team-dark-400.png) and [keyboard focus](focus-dark.png). The status wraps at small widths so the link and Open room stay visible. The primary action stays in place.

The test Grid shows [day](grid-day.jpg), [night](grid-night.jpg), [two cameras](cameras.jpg) and [screen sharing](share.jpg). At 50% zoom, both [the sender](zoom-day.jpg) and [the receiver](zoom-night.jpg) still see the screen and cameras.

## Repeat the checks

Run from the repository root with a display and GPU. Use unused E2E ports in a shared checkout. The first command runs the focused checks without timing assertions on a headless machine. The headed run uses the production client with test hooks. The usual `-- frames` selection includes this meeting check. Set `MEETING_EVIDENCE` to an absolute output directory to capture the meeting. Use a fresh `PERF_OUT` directory for the broader GPU check.

```powershell
npm run e2e -w @foundation/client -- meeting-frames.spec.ts meeting-review.spec.ts
$env:PERF_GPU = "1"
$env:E2E_BUILD = "1"
npm run e2e -w @foundation/client -- meeting-frames.spec.ts
$env:PERF_OUT = "meeting-pan-local"
npm run e2e -w @foundation/client -- "[\\/]frames.spec.ts$"
```

Repeat on a real company board across devices before generalizing to larger rooms, different browsers, slower GPUs or the packaged desktop app. The development run in headless Chromium reached about 19–20 fps with software rendering.

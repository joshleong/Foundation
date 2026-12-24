# A zoom's change of detail fades (2026-12-23)

Across half size a section's words fade out, the look changes while nothing shows, and the bars fade in. `far-night.png`, `near-night.png` and `far-day.png` are the two looks at rest, in WebKit, on a made-up bill of materials.

## Frames

A scripted pinch on a grid of 30 sections, Chromium at 2×, on an RTX 5080, on a computer that was also doing other work. Two runs of each, 300 frames a run.

| | Before | After |
|---|---|---|
| Frames a second, pinching out | 16.6, 17.4 | 20.2, 17.3 |
| Frames a second, pinching in | 16.5, 17.4 | 18.3, 15.3 |
| Middle frame | 33 ms | 50 ms |
| Slowest one in twenty | 250 to 266 ms | 83 to 100 ms |
| Worst | 549 to 649 ms | 566 to 882 ms |

The long stops across the threshold are mostly gone: a pinch restyled a whole section seven times, now once. The middle frame is slower, also with every transition turned off, so the fade is not the cause; what is has not been found. Neither is smooth: a grid this large is far from 60 frames a second.

## Checked

`far-detail.spec.ts` and `zoom-fade.spec.ts` (11, Chromium and WebKit, drawn without a graphics card), `far-detail`, `camera-layout`, `zoom-rest` and `design` unit tests, typecheck.

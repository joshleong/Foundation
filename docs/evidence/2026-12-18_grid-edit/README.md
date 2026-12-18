# Grid input and rendering on 18 December 2026

WebKit on Apple silicon, 1440 × 900 at 2×, using a local test board and the default wheel setting. At the same pointer position, send wheel deltas (0, 8), (2, 16), (6, 12) in CSS pixels. Read the camera and the hit target 90 ms after the last step.

| Measurement | Previous default | Auto |
| --- | --- | --- |
| Starting scale | 60.91% | 60.91% |
| Ending scale | 56.27% | 60.91% |
| Camera movement | +36.17, +24 px | −8, −36 px |
| Hit target | Wheel overlay | Card value |

The new input test also checks a fast swipe beginning at 100 px, an isolated notch and a pinch centered on the pointer. Chromium scales some injected deltas on Retina, so it compares movement with the CSS pixels the browser received.

- [Day](after-light-design.png) and [night](after-dark-design.png) show the Text examples on `#/design`. [Writing in WebKit](day-writing.png) and [finished in Chromium](night-finished.png) show the blank line and controls in the first row of a real test section.
- In the original clipboard reproduction two paste commands made three copies in Chromium. Both copies landed on top of one another in WebKit. The checks now require two distinct placements, undo, paste at the context click, and native editing of selected words.
- [The zoomed-out grid](../2026-12-18_far-detail/) keeps its shapes. The browser checks cover both themes, including restoration of table controls, focused content and full screen.
- The local Apple silicon build passed deep signature verification. The installed app opened a grid and showed Auto selected under General. Physical gestures and native Windows input remain untested. All images here use test content.

Run `npm run e2e -w @foundation/client -- grid-trackpad objects-clipboard text-lines far-detail` to repeat the browser checks.

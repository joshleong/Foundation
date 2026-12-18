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

## Frame times

Production client with test hooks, 1440 × 900 at 2× on the same Apple silicon Mac. Values are the 95th percentile of frame intervals in milliseconds. The two browser tests use different boards, so compare within each test.

The WebKit test opens a Character studio with 11 characters, 12 pictures and their pipeline. It uses a stream of wheel events for a pan and Ctrl+wheel for the zoom sweep. Each pass measures how the camera draws. The separate input checks above cover the default Auto setting.

| WebKit 27.2 | Opening pan | Zoom out and in | Pan after zoom | Pan fitted |
| --- | ---: | ---: | ---: | ---: |
| [Previous client, b8f6301c](webkit/previous.json) | 18 | 64 | 18 | 21 |
| [0.3.205](webkit/frames.json) | 18 | 117 | 18 | 22 |
| [0.3.205 repeated](webkit/repeat.json) | 19 | 114 | 17 | 18 |
| [Defer the label redraw](webkit/settled/frames.json) | 18 | 74 | 18 | 21 |
| [Deferred redraw repeated](webkit/settled/repeat.json) | 18 | 88 | 19 | 20 |

Each pan met the 25 ms target. The rapid zoom sweep missed it on every pass. Waiting for zoom to settle before updating section typography reduces repeated layout while the camera is moving. The per-frame measurements also show occasional stalls that a percentile alone can hide.

[Chrome 160 on macOS](chrome.json) used 10 sections with 180 notes and 20 embedded test pages. The pan took 9 ms, the pinch took 11.5 ms, and dragging a card took 16.8 ms. Panning with live frames running took 26.3 ms. That pass, the sign-in transition, opening and closing panes and framing the selection missed the test budget of 20.8 ms at the 95th percentile.

The production frame checks are `PERF_GPU=1 E2E_BUILD=1 npm run e2e -w @foundation/client -- webkit-frames` and `PERF_GPU=1 E2E_BUILD=1 npm run e2e -w @foundation/client -- '(^|/)frames[.]spec[.]ts$'`.

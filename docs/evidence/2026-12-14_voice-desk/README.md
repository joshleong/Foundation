# Voice control · 14 December 2026

## Grid and council

[Before](before.png) and [the menu](menu.png) show the bottom bar on a scratch board. **More → Voice control** opens the [local panel](local.png). [Fit the grid](fit.png) previews the camera change. A local admin with dev login enabled can navigate the grid and sees why the other modes are unavailable.

The offline specimen on `#/design/agents` came first. Both themes fit the narrow width without horizontal overflow.

| Width | Day | Night |
|---|---|---|
| 260 px | [Day](specimen-260-day.png) | [Night](specimen-260-night.png) |
| 400 px | [Day](specimen-400-day.png) | [Night](specimen-400-night.png) |
| 560 px | [Day](specimen-560-day.png) | [Night](specimen-560-night.png) |

## One window

[Day](window-day.png) and [night](window-night.png) show a synthetic directory window. The ring previews a proposed point. The timings in those pictures include a Playwright stub. No real screenshot was sent to a provider.

- `npm run e2e -w @foundation/client -- voice-desk.spec.ts` passed by day and night. A speech stand-in supplied interim words. Cancelling dropped them. A second request showed the grid. A draft moved from both the talk sheet and the council without sending it. A simulated model and window tested discard, approval, Escape during apply and recovery after an uncertain result.
- `npm run e2e -w @foundation/client -- agent-pane.spec.ts` passed all three existing council and agent-panel tests on rerun.
- A synthetic browser stream verified one silent JPEG at 1280 × 800 from 2560 × 1600, with all tracks stopped after success, cancellation during selection and playback failure.
- The Windows bridge was also exercised against a disposable, offscreen Windows Forms fixture with its own process and window ids. Only the fixture was targeted. The form changed colour on mouse-up. One click arrived and a second attempt with the old image failed the freshness check. The fixture observed one mouse-up in total.
- In one run with this 595 × 245 fixture the first capture took 1.62 s, the next capture 55 ms and an approved click including a fresh pixel check 51 ms. Recompiling on each request previously took 2.72 s for capture and 2.04 s for a click in a separate run. These are individual local observations under variable load. They exclude speech, model latency and the time a person takes to approve.
- Server tests use stand-ins for both decision providers and the input target. They cover credential storage, access, expiry, cross-session and cross-board refusal, replay, malformed inputs and provider failures. The Windows test compiles the helper on supported systems.

Real speech, live provider accuracy and billing, native typing and scrolling in third-party apps, and the packaged client remain unverified. No paid requests were made.

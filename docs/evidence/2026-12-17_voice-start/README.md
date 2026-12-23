# Voice control from the bottom bar

| Try it | Day | Night |
| --- | --- | --- |
| Press the small up arrow beside the microphone to review a request. The microphone still starts direct speech. | [Toolbar](launcher-day.png) | [Toolbar](launcher-night.png) |
| Preview the whole grid, draft a council question or draw a box in one Windows app. | [Starter cards](start-day.png) | [Starter cards](start-night.png) |
| With Local rules and an empty request, click the picture to place the ring. Check the target before pressing **Apply once**. | [Point](point-day.png) | [Point](point-night.png) |
| Switch to **Ask about picture** for a private answer from one seat. | [Answer](../2026-12-17_council-sight/private-day.png) | [Answer](../2026-12-17_council-sight/private-night.png) |
| Review the offline examples at `#/design/agents`. | [Example](example-day.png) | [Example](example-night.png) |

The screenshots use a test grid, simulated speech, a generated inventory image and provider stand-ins. No live model calls, microphone recording or real desktop input were used in this pass.

**Results.** Nine Playwright scenarios passed, including the two bottom bar layout checks. The launcher and keyboard return were checked in day and night modes at 280, 320, 400 and 560 px. The final `npm run check` ran with six logical processors available and passed 2,095 tests with eight skipped. Type checking and the security scan passed. Earlier runs under load hit several timeouts. All 49 tests in the affected server files also passed serially. The grid GPU stress test from the previous pass was not repeated.

**Coverage.** `voice-start.spec.ts` exercises the launcher, local starters, draft recovery, pointing, cancelled redraws, missing-key routing and keyboard focus. `voice-region.spec.ts` switches between a paid action model and a private reader. Enter in question mode cannot submit to the action model. `voice-desk.test.ts` verifies that cancelling a redraw keeps the crop and its original expiry while revoking the prior approval.

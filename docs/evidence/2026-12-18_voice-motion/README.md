# Voice control and agent setup

[Open the illustrated sheet](start-day.png) from the arrow beside the microphone. These are the three action keys in the running client. The recording plays each hover in order. In the app they stay still until you interact.

![The cards fit to the frame, a reply appears and the selection expands](actions.gif)

| Task | Day | Night |
| --- | --- | --- |
| Compare the starting point | [Before](../2026-12-17_voice-design/start-day.png) · [After](start-day.png) | [Before](../2026-12-17_voice-design/start-night.png) · [After](start-night.png) |
| Speak and review the draft | [Listening](listening-day.png) · [Council](council-day.png) | [Listening](listening-night.png) · [Council](council-night.png) |
| Select part of a window and check where the click will land | [Crop](choose-day.png) · [Review](point-day.png) | [Crop](choose-night.png) · [Review](point-night.png) |
| Check the area after applying one step | [Sent](sent-day.png) · [Fresh picture](checked-day.png) | [Sent](sent-night.png) · [Fresh picture](checked-night.png) |
| Read a private answer | [Question](ask-day.png) · [Answer](private-day.png) | [Question](ask-night.png) · [Answer](private-night.png) |
| Choose an agent or decision model | [Before](../2026-12-17_council-sight/setup-specimen-400-day.png) · [After](setup-specimen-400-day.png) | [Before](../2026-12-17_council-sight/setup-specimen-400-night.png) · [After](setup-specimen-400-night.png) |
| Check the narrowest layouts | [280 px window](narrow-day.png) · [260 px panel](setup-specimen-260-day.png) | [280 px window](narrow-night.png) · [260 px panel](setup-specimen-260-night.png) |

## Interaction checks

The offline examples at `#/design/agents` were measured at 260, 400 and 560 px. The voice sheet fit at both 100% and 125% zoom in day and night, with no horizontal overflow. See [dimensions](voice-dimensions.json). The live grid tests use simulated speech and provider replies, an inventory image and a mock window. No paid call, real microphone recording or Windows input was used.

- Hover previews what a key will do. With keyboard focus, the end state appears immediately. With reduced motion, the artwork, listening bars, selector and check stay still.
- Cancelling a recording restores the draft. Pressing Enter after a preview is ready cannot send a second paid preview. Focus moves to the selection when drawing, to the summary before desktop approval and back to the draft on discard.
- The image stays fixed as a crop's dimensions change. Keyboard resizing respects all four edges, including a click in the last pixel. A receipt confirms the step was sent. Only **Check area** requests the fresh picture.
- A provider card and its Review button are separate controls. The supplied keys and availability states in the screenshots are test fixtures.

## Motion measurements

The isolated test traversed the three voice actions four times, then the six agent cards and three decision providers twice in Chromium with GPU acceleration. The target allows at most 5% of frame intervals over 20.8 ms. The GIF samples the actual CSS transitions at 25 frames per second for playback. Timing measurements were made separately.

| Interaction | Frames | 95th percentile | Over 20.8 ms |
| --- | ---: | ---: | ---: |
| Voice action keys | 272 | 19.0 ms | 0% |
| Agents and decision APIs | 351 | 18.5 ms | 1.1% |

The separate full-grid GPU test still missed the same two targets seen in the [earlier development run](../2026-12-17_council-sight/README.md). Sign-in arrival had 5.3% of frames over budget. Panning with 20 live embeds had 14.9% over budget. This test runs outside Voice control and agent setup. See [the measurements](timings.json).

The ten browser scenarios passed. The final listening and narrow-layout checks also passed in both themes after a hover contrast correction. Live microphone recognition, billable provider calls, mixed-DPI desktop selection and the packaged app were outside these checks.

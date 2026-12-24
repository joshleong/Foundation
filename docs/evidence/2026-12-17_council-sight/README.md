# Council view, desktop areas and agent setup

## Walkthrough

| Step | Day | Night |
| --- | --- | --- |
| Compare the original panel to the new cards | [Before](setup-before-specimen-400-day.png) · [After](setup-specimen-400-day.png) | [Before](setup-before-specimen-400-night.png) · [After](setup-specimen-400-night.png) |
| Choose a council agent or a decision API | [Agents → Add](setup-grid-400-day.png) | [Agents → Add](setup-grid-400-night.png) |
| Connect an account | [Key guide](setup-key-day.png) | [Key guide](setup-key-night.png) |
| Review provider connections | [Settings](setup-settings-day.png) | [Expanded settings](setup-settings-expanded-night.png) |
| Ask about a selection and follow the council's pointer | [Table range](grid-council-day.png) | [Voice request](grid-voice-night.png) |
| Press the frame beside the council mic | [Start](start-day.png) | [Start](start-night.png) |
| Move the box or pull a corner | [Choose an area](choose-day.png) | [Choose an area](choose-night.png) |
| Ask one seat about this picture | [Private answer](private-day.png) | [Private answer](private-night.png) |
| Check the ring before approving one click | [Preview](approve-day.png) | [Preview](approve-night.png) |

All pictured grids, windows and provider states are test fixtures. The desktop example isolates the Aluminium row. The council's answer stays in this dialog. Only a draft that the person reviews and sends can carry that answer into the grid conversation.

## Checks

- The final standard `npm run check` passed with 2,080 tests passing, eight skipped, and clean type and security checks. Four test files had intermittent timing failures during earlier runs. All 49 of their tests also passed when the files ran serially. No deadlines or assertions changed.
- The route tests cover session and board access, key handling, provider requests, crop bounds, changed frames, replay and single-use approval.
- After integrating the shared council update, all ten Playwright scenarios passed across `agent-connections`, `council-view`, `jev-setup`, `shared-council-visibility`, `voice-desk` and `voice-region`.
- Playwright ran against isolated local servers. The setup, council view and voice tests covered day and night, a scripted agent using the selected card, hearing a synthetic request, resizing a crop by pointer and keyboard, asking about the crop, reviewing a step and applying it once. The browser still used a canvas stream. Paid providers used stand-ins.
- The design page shows 260, 400 and 560 px specimens. The live Agents pane was resized to 300, 400 and 560 px. The tests check overflow, hover, reduced motion and entering setup without starting a paid request.
- The [Windows picker check](native-picker.md) exercised drag direction, capture loss and cancellation. A separate native run used disposable offscreen Windows Forms. The helper captured a 500 × 200 pixel DPI-aware client and a 1000 × 400 pixel virtualized client at 200% display scaling. For a 200 × 80 crop starting at (120, 40), the midpoint click reached (220, 80) in the first client and (110, 40) in the second client's logical coordinates. Both received a wheel delta of −120 and refused an out-of-bounds crop and a stale click.

Live speech, paid model outputs, a physical drag on a visible Windows overlay, mixed-DPI monitors, real third-party input and the packaged desktop build still need hands-on checks.

## Motion

[Frame timings](timings.json) came from headed Edge at 1440 × 900 and 2× display density on an RTX 5080. These measurements preceded integration with the shared council update.

| Interaction | Frames | 95th percentile | Over 20.8 ms |
| --- | ---: | ---: | ---: |
| Hover and press each agent card twice | 270 | 16.7 ms | 0% |
| Drag the selection in the design example | 258 | 16.7 ms | 0% |

The full `PERF_GPU=1` grid benchmark exceeded budget in development and in the production web build. Its test board contains 180 notes and 20 live embeds. In the production run, 7.1% of frames went over budget when panning with live embeds, 10.4% when opening panes and search, and 15.3% during framing glides. The target is at most 5%. The development repeat also missed the sign-in opening target. The benchmark does not isolate a cause.

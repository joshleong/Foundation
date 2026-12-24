# Voice control from the bottom bar

Use the arrow next to the microphone. Opening the sheet starts no recording. Choose an illustrated key, type a request or press **Speak**. The model beside **This grid** controls which service can suggest a step.

| Try it | Day | Night |
| --- | --- | --- |
| Start with the three local choices | [Start](start-day.png) | [Start](start-night.png) |
| Review the grid question before sharing it | [Council](council-day.png) | [Council](council-night.png) |
| Draw a box in a window preview | [Selection](choose-day.png) | [Selection](choose-night.png) |
| Ask one seat privately | [Question](ask-day.png) · [Answer](private-day.png) | [Question](ask-night.png) · [Answer](private-night.png) |
| Point at a spot or use a decision model | [Local](point-day.png) · [Claude](approve-day.png) | [Local](point-night.png) · [Claude](approve-night.png) |
| After applying, request a fresh picture inside the same area | [Sent](sent-day.png) · [Checked](checked-day.png) | [Sent](sent-night.png) · [Checked](checked-night.png) |
| Check a narrow window | [280 px](narrow-day.png) | [280 px](narrow-night.png) |

The offline examples at `#/design/agents` use an inventory list. They run on the page without microphone, desktop or provider access. Compare the [previous start](../2026-12-17_voice-start/start-day.png), [previous click review](../2026-12-17_voice-start/point-night.png) and [provider setup](../2026-12-17_council-sight/setup-specimen-400-day.png).

## What the checks cover

`npm run check` passed with six logical processors available. Type checking and the security scan passed, 2,107 tests passed and eight were skipped. The plan check passed. The seven browser scenarios passed in two groups after a disk space interruption. An earlier pass caught a one-point rounding error at the middle of a fractional-height picture. The final test verifies the click lands at 75% across and 50% down.

In the development app, both themes fit 260, 400 and 560 px. Keyboard selection worked. Hover moved the illustrated pointer four pixels on each axis. Reduced motion kept it still. The design page made zero voice requests.

- The browser scenarios use simulated speech, generated inventory pictures and stand-ins for Windows and the providers. A question goes to the chosen seat only after **Send question**. Selecting a point starts a preview. **Apply once** removes the picture. Only a separate **Check area** request returns a new picture, with an empty draft and no approval.
- The server tests cover expiry, changed windows, permission loss, different grids and sessions, duplicate requests, superseding captures and failed actions. The compiled Windows helper was tested with synthetic pixels. Altering a pixel outside the crop left the JPEG identical. An edit inside changed it.
- Live microphones, paid providers, mixed-DPI displays and the packaged desktop app still need hands-on testing. The previous [grid stress test](../2026-12-17_council-sight/README.md) missed its frame budget.

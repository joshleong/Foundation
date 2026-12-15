# Assistant setup and rendering checks

The board data, speech and provider replies in these checks are synthetic. No provider account, microphone or paid request was used.

## From Add to a voice preview

- [Add at 260 px](assistant-setup-260-day.png) · [400 px by day](assistant-setup-400-day.png) · [400 px at night](assistant-setup-400-night.png)
- [TypeSafe key steps](guide-400-day.png) · [narrow](guide-260-day.png) · [night](guide-400-night.png)
- [OpenAI connection](openai-400-day.png) · [narrow](openai-260-day.png) · [night](openai-400-night.png)

The design page was measured at 260, 400 and 560 CSS pixels in both themes at 2× scale. The guides fit horizontally. The Add pane scrolls vertically. In the browser, choosing a ready T3 agent left starting a session unchecked. Switching between providers preserved the request. The Jev sample sent only “Fit the grid” and an empty list of targets. The check exercised refusal, success and confirmed key removal. The OpenAI stand-in received one key write and no run.

## Motion and wire routing

The two-axis spring reported one full position per tick and exact synchronous positions for direct updates and reduced motion. Wire paths were compared with the implementation before the routing changes, with seed 24498. All 20,000 segment comparisons and 240 paths matched. Three runs of 20 cold routes past 24 cards took 632, 757 and 765 ms before the change and 66, 58 and 114 ms after it on this busy machine. The separate wire test measured 155 ms against its 400 ms budget. These measurements cover route computation alone.

## Rune in Edge

[Edit a note by day](gpu/rune-editor-day.png) · [Flow and a side dock at night](gpu/rune-flow-night.png)

With the optimized Rune build, a single press selected a note. A double-click on the framed note moved it into the web editor. Its left, top, width and height stayed within 3 CSS pixels of the original. The check typed, switched to markdown through the card menu, pressed Escape and found the updated text back on the canvas. It also changed the selection without a pointer and verified the editor released the card. A separate check exercised the Text, Flow and side controls.

Two repeat scenes with unchanged tokens caused zero 1×1 colour readbacks. Overriding one token caused one new readback and the corresponding colour changed.

Default rendering, WebGPU fallback, switching renderers and the table handoff were exercised in Edge. The assistant profile examples kept both animated marks inside their 88×104 frames.

[The same note on the web](gpu/note-markdown-web.png) · [in Rune](gpu/note-markdown-rune.png) · [profile](portrait-0.png) · [fallback mark](portrait-1.png)

The two note crops both measured 483 × 382 pixels. Their mean absolute difference was 2.94 on a 255-point scale. The linked phrase took the pointer at the same coordinates. The two images show a difference the aggregate score misses. Rune omits the person's byline at rest. The web editor shows it. The two renderers also use different bullets and code fonts.

The section check exercised adding a note, renaming the section, opening the context menu, cancelling a removal, swapping two sections, resizing and removing a note, opening a section and going back. The profile check kept the selected seat while its pane opened.

The timing harness now selects a note before taking its handle and checks both the saved location and the actual on-screen layout after release. Each renderer starts with a fresh copy of the same board. A drop in the web renderer can otherwise leave explicit cell positions that would switch the next measurement to the web layer even with Rune on.

## Frame timing

The 60 fps check did not pass. The headed Edge run used an RTX 3090, a 1440 × 900 viewport and a device scale factor of 2. These are web renderer measurements from the existing interactive board test. The machine was also running other builds and test processes. They show what happened under load and cannot establish a regression or parity.

| Interaction | 95th percentile | Frames over budget |
| --- | ---: | ---: |
| Board at rest | 6.4 ms | 0% |
| Pan | 24.3 ms | 11.9% |
| Pinch | 18.2 ms | 3.9% |
| Drag a card | 42.4 ms | 18.6% |
| Pan with live apps | 304.1 ms | 57.3% |
| Open and close panes | 169.8 ms | 36.9% |
| Frame a selection | 169.8 ms | 100% |

The test allows a 95th percentile up to 20.83 ms and at most 5% of frames over budget. Sign-in animation while moving the pointer and typing also fell below its 55 fps floor. The web renderer remains the default. The paired test checks Rune against a different fixture and uses its own 4 ms tolerance.

### Paired run on 300 notes

Both renderers completed the gestures below. The drag changed the saved position and the visible layout in both trials. Neither camera moved during the drag. Rune rebuilt no scenes during either pan. The test reached its 15-minute limit while opening the board with live apps. The two boards therefore did not pass the full comparison.

| 95th percentile frame time | Web | Rune |
| --- | ---: | ---: |
| At rest | 97.0 ms | 6.5 ms |
| Pan, fitted to the board | 412.1 ms | 72.7 ms |
| Pinch, fitted to the board | 454.5 ms | 90.8 ms |
| Pan, framed on a note | 472.7 ms | 96.9 ms |
| Pinch, framed on a note | 606.3 ms | 97.1 ms |
| Drag a note | 273.0 ms | 60.5 ms |

These trials ran sequentially under changing load. For example, delivering 180 wheel events on the fitted web board took about 167 seconds. The timings are diagnostic. They do not predict performance on an idle machine. Use the full `rune-frames.spec.ts` and `frames.spec.ts` checks on a quiet machine before changing the default.

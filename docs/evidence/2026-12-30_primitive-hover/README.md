# Hovering over primitives

The note under the pointer should come forward without changing the grid. On a stack the pull should make it clear which sheet will come off.

| Synthetic example | Day | Night |
| --- | --- | --- |
| Original design sample | [Before](before-design-day.png) | [Before](before-design-night.png) |
| Revised design sample | [After](after-design-day.png) | [After](after-design-night.png) |
| Overlapping notes at rest | [Rest](rest-day.png) | [Rest](rest-night.png) |
| Pointer over the back note | [Hover](hover-day.png) | [Hover](hover-night.png) |
| Top sheet of a stack | [Pull](stack-day.png) | [Pull](stack-night.png) |

## Visual review

The pair of bars and the dots competed with the title. The new pull sits across the edge so the title and byline can use the full header. The gradient fades into the paper. The dark theme relies more on the change in overlap than on the shadow.

The design sample stayed 240 × 152 CSS pixels. The surface moved up 2 px. The note pull measures 56 × 9 CSS pixels and the image pull measures 40 × 9. They share a slit, translucent fill and rim.

| Review out of 10 | Purpose | Hierarchy | Alignment | Density | Wording | Narrow width | States |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Before | 7 | 7 | 7 | 7 | 7 | 7 | 6 |
| After | 9 | 9 | 9 | 9 | 9 | 8 | 9 |

## Interaction checks

- In Chromium, moving over the overlap kept the back note in front. Leaving restored the original shadow and order. The anchor, note data and selection stayed unchanged. An existing selection kept its tools above the hovered note.
- The day and night checks covered resizing, dragging, editing, stacking, turning pages, pulling off a sheet and undo. A live app rose with its frame and kept its document and size.
- With reduced motion the overlap and shadow changed immediately without displacement. The CSS checks also covered touch input and the Beta flag.
- Workspace type checking passed. The client suite passed 1,342 tests and skipped two. The server test for stopping a child process timed out at 300 seconds. The browser checks reported individual results before Windows test server teardown stalled.
- The fitted live page check failed at 39% scale on the original revision and this branch. The frame remained unmounted in a crowded section. Neither the packaged app nor the Beta build was tested.

## GPU comparison

One run each on the development server in headed Chromium at 1440 × 900 and 2× pixel density, with 180 notes and 20 live panels. The figures are 95th percentile frame times in milliseconds. The target is at most 20.8 ms with at most 5% of frames over budget. These are whole-grid checks and do not isolate the hover animation.

| Action | Original (21db7a95) | Over budget | With hover | Over budget |
| --- | --- | --- | --- | --- |
| Opening sign-in | 33.2 | 5.8% | 33.2 | 7.7% |
| Sign-in at rest | 16.7 | 0% | 26.5 | 9.2% |
| Moving over sign-in | 16.8 | 0% | 16.7 | 0% |
| Pressing sign-in | 16.7 | 0% | 16.7 | 0% |
| Typing | 16.7 | 0% | 16.7 | 0% |
| Loading the board (measured separately) | 266.4 | 21.4% | 349.4 | 25% |
| Transition into the board | 16.7 | 1.6% | 16.8 | 1.6% |
| Grid at rest | 16.8 | 0% | 16.7 | 0% |
| Panning | 16.7 | 0.7% | 16.7 | 0.5% |
| Pinch zoom | 49.9 | 20.2% | 49.9 | 20.6% |
| Dragging a card | 33.3 | 9.2% | 33.4 | 8.9% |
| Panning with live apps | 16.7 | 0.7% | 16.8 | 0.2% |
| Opening and closing panes | 33.4 | 9.3% | 33.5 | 13.2% |
| Framing the grid | 133.2 | 65.4% | 116.5 | 95% |

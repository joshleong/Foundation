# Finding work on the timeline

Press **H** on the Grid. The menu beside the clock lists activity types and readable conversations in this range. Select a lane icon to focus it or press it again to return to everything. **[** and **]** follow the filter. A message seeks to its time. Its separate open button takes you to the original local thread.

## Visual checks

| What to look for | Day | Night |
| --- | --- | --- |
| Original timeline | [Before](before/band-light.png) | [Before](before/band-dark.png) |
| Six lanes with faces, images and channel labels | [Grid](band-light.png) | [Grid](band-dark.png) |
| Activity from one conversation | [Fan shroud](channel-c1-light.png) | [Fan shroud](channel-c1-dark.png) |
| The same agent across a filtered view | [Agents](agents-light.png) | [Agents](agents-dark.png) |
| Created cards | [Changes](changes-light.png) | [Changes](changes-dark.png) |
| Image preview | [Printed shroud](tip-light.png) | [Printed shroud](tip-dark.png) |
| Lane icons at 880 px | [Medium](band-880-light.png) | [Medium](band-880-dark.png) |
| Wrapped controls at 360 px | [Narrow](band-360-light.png) | [Narrow](band-360-dark.png) |

The design examples use fixture data, including a sample portrait and fan drawing. On the [local Grid](grid-thread.png), two private channels shared a place. Switching between them changed both the track and the list. Keyboard stepping skipped the other channel and opening the reply reached its message in the correct thread. The section filter stayed independent of the Grid filter. Both themes fit the 360, 450, 700, 880 and 1,000 px checks.

The full-slice browser fixture contained 1,960 messages and 40 recording placeholders. The Grid kept all 2,000 marks and first mounted 12 messages and 12 recordings. Expanding showed 24 messages. Selecting voice and video reset the page size and brought the selected recording into view. A separate test keeps the latest completed call available during a burst. The server tests exercise missing membership even for an admin, removed messages, direct conversation names for each reader and thread roots.

## Transcript scrollbars

| Surface | Day | Night |
| --- | --- | --- |
| Team transcript before | [Day](transcript-team-before-light.png) | [Night](transcript-team-before-dark.png) |
| Team transcript on hover | [Day](transcript-team-light.png) | [Night](transcript-team-dark.png) |
| Team transcript at rest | [Day](transcript-idle-light.png) | [Night](transcript-idle-dark.png) |
| Live meeting | [Day](transcript-live-light.png) | [Night](transcript-live-dark.png) |
| Replay | [Day](transcript-replay-light.png) | [Night](transcript-replay-dark.png) |
| Timeline replay | [Day](transcript-timeline-light.png) | [Night](transcript-timeline-dark.png) |
| Disposable Grid meeting | [Day](transcript-board-light.png) | [Night](transcript-board-dark.png) |
| Hosted section fixture | [Day](transcript-section-light.png) | [Night](transcript-section-dark.png) |
| Embedded room fixture | [Day](transcript-embedded-light.png) | [Night](transcript-embedded-dark.png) |
| Guest fixture | [Day](transcript-guest-light.png) | [Night](transcript-guest-dark.png) |

Chromium kept an 8 px grab area and drew a 2 px line while hovered or scrolling. With the pointer away, the line disappeared after 700 ms of inactivity. The Grid meeting used a simulated camera, 12 typed notes, automatic follow and Home. Its existing Alt-wheel hint can cover part of the line on hover. Hosted pages used the real assets and local fixture responses. The Rust service passed `cargo check --locked --offline`. Browsers with only standard scrollbar styling choose their own thin width.

## Frame timings

The timeline scrub in Chromium sampled 141 frames, with a 16.7 ms median, a 33.3 ms 95th percentile and a 33.4 ms maximum. The separate production client check used Edge on this machine's GPU, two simulated cameras, a 200-note Grid and a shared screen. Other local checks were running. These are page frame intervals on one machine.

| Input | Mean fps | First frame | 95th percentile | Worst frame | Over 34 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Scripted pan with cameras | 30.8 | 33.2 ms | 33.4 ms | 66.6 ms | 2 of 120 |
| Scripted pan with screen share | 29.5 | 33.4 ms | 33.4 ms | 100 ms | 3 of 120 |
| Browser wheel with screen share | 59.1 | 33.2 ms | 16.8 ms | 33.4 ms | 0 of 252 |
| Browser drag with screen share | 54.6 | 33.3 ms | 19.1 ms | 66.7 ms | 4 of 129 |

The focused check passed the 34 ms threshold at the 95th percentile. Long frames remain. See [the original pan comparison](../2026-12-15_meeting-pan/README.md) for repeated runs, the wider GPU results and the limits of this setup. The actual company board and packaged desktop app still need verification.

## Reproduce

The live-edit check uses Free layout and the visible card grip so a drag can land between Grid positions. It still verifies that edits appear on the open timeline and that scrubbing shows the card at both positions. The Council check uses its own close button while open. The picture check verifies both the track and the sidebar.

Use separate E2E ports in a shared checkout. The GPU test requires a display and Edge.

```powershell
npm run check
npm run plan:check
cargo check --locked --offline --manifest-path apps/chatserver/Cargo.toml
npm run e2e -w @foundation/client -- timeline-channels.spec.ts timeline-faces.spec.ts timeline-live.spec.ts timeline.spec.ts timeline-meeting.spec.ts transcript-scroll.spec.ts
$env:PERF_GPU = "1"
$env:E2E_BUILD = "1"
npm run e2e -w @foundation/client -- meeting-frames.spec.ts
```

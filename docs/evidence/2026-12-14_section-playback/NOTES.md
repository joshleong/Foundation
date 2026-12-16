# A bracket review in one section

[Watch the review and its replay with sound](bracket-review.mp4). The first 26 seconds show the live room. At 0:27 the organizer scrubs the section’s timeline, opens the discussion at that point and then plays it from the beginning.

Sage and Piper read a prepared exchange using local Kokoro voices. The browser opens a synthetic Grid and renders a generated STEP bracket. Playwright recorded the visible browser. The MP4 uses the four voice clips saved by the meeting, synchronized to the speaking tiles for the live and replay portions. The browser check independently verifies that replay plays those saved clips. No personal media, calls to paid speech providers or invitations were used.

## What to try

1. Put a STEP model in the same section as the meeting. Choose **Agent review**, preview the lines and start the recorded review.
2. [Pull the agents from their seats](01-room.jpg) and [move them beside the part](02-on-grid.jpg). The agent’s original seat says **On grid**. Click the floating face for **Return to room**. The arrow keys move it, with Shift for a larger step.
3. [Show CAD](03-presenting.jpg), move the speakers, hide the model and return one to the room.
4. Open the [section clock](04-section-timeline.jpg) and drag into the discussion. **Replay meeting** starts at the selection. [Select a line](05-section-replay.jpg) to revisit its camera positions and model. Pause stops the voice and mouth. Home returns both speakers to their initial seats.

## Coverage

- `section-playback.spec.ts` uses the real file preview, the recorded voices and both drag and keyboard placement. It checks that an agent review never requests a microphone or camera.
- `section-meeting.spec.ts` records two synthetic browser camera streams. [The pinned tile plays the recording](camera-replay.jpg). Its video element stays connected while moving and returning. Agents appear after their invitations. A separate private meeting verifies access restrictions.
- Server tests cover the review owner, joined editors, observers, other sections, archived files, recording opt-out and dismissal. Review playback uses the section at start, with explicit presentation gestures. Bystanders’ pointers and later board edits stay out.
- The same presentation on the design page in [day](design-light.jpg) and [night](design-dark.jpg) fitted 260, 400 and 560 px panels. The content widths were 258, 398 and 558 px with no horizontal overflow. The [day](ember-day.jpg) and [night](ember-night.jpg) close-ups show the starter Ember’s speaking face.

The browser run used the bundled starter characters and local Kokoro. Five scenarios passed. The optional local Whisper and separate ChatForm service scenarios skipped. Two browsers on one computer supplied the camera streams.

```sh
npm run e2e -w @foundation/client -- section-playback.spec.ts section-meeting.spec.ts meeting-review.spec.ts grid-meetings.spec.ts
```

## Limits

The shared state is the presented model and when it appears. Each viewer controls rotation and zoom. Placement samples are 200 ms apart. A shorter movement can be missed, and outlying faces fit against the replay edge. Ember uses its existing speaking animation. Explicit avatar choices are preserved.

The separate [Edge frame trace](edge-frames.json) on the large board exceeded the 5% late-frame budget for card dragging (6.6%), the pane and search transition (9.4%) and framing (6.5%). These are measurements on the benchmark board. The unrelated WebKit character-studio trace matched the same test filter and was stopped on Windows.

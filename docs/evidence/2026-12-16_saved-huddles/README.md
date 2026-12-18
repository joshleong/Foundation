# Saved Huddles from Today

16 December 2026 · Windows · #377

After the last device leaves, open **Today → Saved Huddles**, choose the Grid and select the call on its timeline. The live Grid stays in view. Only the selected Grid's history is requested. A user can browse without joining, starting a camera or playing sound.

[Day](open-light.png) · [Night at a narrow width](narrow-dark.png) · [Today with no live Huddles](room.png) · [Two saved calls on one timeline](saved-calls.png)

All images use local fixtures. The design samples are on `#/design/today`. Day and night checks covered narrow labels, keyboard focus and the parent Grid hint. The Today view at 380, 480, 850 and 1440 CSS pixels covered search, retry, empty lists, delayed responses, closing and reopening. Browsing the list made zero history requests.

## Playback and access

The shared browser test uses two local ChatForm processes, a disposable Postgres database, Vite, three browser clients, simulated cameras and microphones, and the local Council and Kokoro companions. Use the local server setup at the top of `apps/chatserver/tests/grid-huddle-browser.mjs`, then run it with `HUDDLE_TODAY=1`, `HUDDLE_COUNCIL=1` and `HUDDLE_KOKORO=1`.

- Both participants saw and heard one another through a signaling reconnect. The host and guest saw the agent answers and card edits. The third client could revisit the linked note and table from the saved transcript.
- After both participants left, Today opened the saved timeline from another Grid. Selecting a destination made one history read. Play loaded the saved lines without a Huddle socket or a camera tile.
- Restarting and saving the same Huddle retained both calls. From the second call, Replay from the start opened the first and played the first agent's locally synthesized voice. Space on the track worked too.
- Browser fixtures supplied 30 sessions, an empty list and an access denial. At 368 px, the first and last of 30 calls both opened. A paused session stayed paused after a time range refresh. Empty and denied histories left playback disabled.

Shared saves contain text and card references. Local playback generates agent voices. There is no archived audio or video on the shared server.

## Background traffic on a shared Grid

A request trace on this same local browser scenario, with the model and voice options off, exposed repeated HTTP 404s during a Huddle. Four page loads across three clients produced 126 missing-route responses before the change and 16 afterward. Timings can change how often a retry fires. This comparison measures client requests on the local fixture.

| Request group | Before | After |
| --- | ---: | ---: |
| Board trail marks | 36 | 0 |
| Plan stream, Plan and feedback summary | 29 | 0 |
| Note and table indexes | 26 | 0 |
| Tool catalog | 11 | 0 |
| Full server's Today counts | 8 | 0 |
| App, face and preference lookups | 16 | 16 |

The browser test checks for zero requests to the first five groups while still requiring Grid sync, Council, live media and history to work. Separate fixture checks delayed capabilities, then simulated a 503 followed by a successful retry. Both reached Saved Huddles without hitting the five groups. A legacy server returning 404 for capabilities still started the normal readers. The remaining startup lookups are outside this change.

## Other checks

- All eight saved Huddle unit tests passed. The full-server Playwright suites for timeline meetings and channels, Plan, trail marks, note pages, Today and tools had 24 passes. Two tests that need a real Vision installation were skipped. The stand-in runner was used. Screenshots from these suites went to a disposable directory.
- The first combined voice run after adding the access-denied case timed out opening the third Grid before the replay test. A rerun passed, as did the final run after the network changes.
- The production GPU test still misses its 60 fps budget on panning across live embedded apps. It measured 33.3 ms at the 95th percentile, with 30.1% over budget. Ordinary Grid panning, card dragging and keyboard framing each measured 16.8 ms at the 95th percentile. This is a general Grid benchmark. It does not measure a live video call.

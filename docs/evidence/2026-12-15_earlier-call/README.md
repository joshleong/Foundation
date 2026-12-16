# Replay after a Huddle restarts

The Today specimen shows a current save, an earlier save and an unsaved Huddle in [day](design-light.png) and [night](design-dark.png). The row fit at 209, 240, 296 and 360 CSS pixels. At narrow widths the counts wrap below the play action.

## End a call and start another on the same card

Two Chromium participants used synthetic cameras and microphones on two local Rust processes with one disposable PostgreSQL database. A third window replayed the same saved exchange across Grids, on the same Grid and again after the first two people left and one started a new call on that card.

* [Replay earlier call](today-earlier.png) showed the earlier save’s counts and time. The camera row still opened the new call. Today received no transcript, meeting participants or card IDs.
* Enter opened the [earlier exchange on the Grid timeline](today-earlier-replay.png). The test checked the saved ID, the selected line, one history read and no participation by the viewer. With local voices enabled it also checked the final speaker and actual audio progress.
* A new typed note saved from the restarted call restored the current Replay action. The new review contained just that note. Both saves were available on the timeline.

Run `apps/chatserver/tests/grid-huddle-browser.mjs` with its local setup and `HUDDLE_TODAY=1`. The first run used two agent greetings. A second run with `HUDDLE_KOKORO=1` and `HUDDLE_COUNCIL=1` used local companions and saved eight agent lines, a note and a checklist.

The Rust tests cover access withdrawal, replacement Grids, other Huddles, preference for a current save even with clock skew, and tied save times at positions 30 and 31. Before the change the two new restart checks returned no earlier save. Both passed in the 107-test suite.

# Replay Council work from Today

The design samples show [Today in daylight](design-light.png) and [at night](design-dark.png), and the [day](timeline-light.png) and [night](timeline-dark.png) versions of the saved transcript. Active Grids fit widths of 209, 240, 296 and 360 CSS pixels without horizontal overflow.

## From a live call to an editable card

The [active row](today.png) and [timeline](today-replay.png) are from a disposable local Grid. Three Chromium windows used two Rust server processes on one local Postgres database. The two participants used simulated cameras and mics. Their meeting stayed live throughout playback in a separate window.

Set `HUDDLE_TODAY=1` when running `apps/chatserver/tests/grid-huddle-browser.mjs` in its local test setup. Without a model, the last of two consecutive agent greetings must play instead of rewinding. With local companions already running, set `HUDDLE_KOKORO=1` and `HUDDLE_COUNCIL=1` as well. These cases ran on Vite port 26741.

1. Sage and Piper spoke two greetings and three replies. The local Council model answered Rowan’s requests for a camera note and checklist. The saved review contained eight agent lines and two card links.
2. In a third window, Enter on Replay opened the right Huddle’s saved conversation from a different Grid and again on the same Grid. Each press requested history once. The test delayed the first Kokoro probe and checked the last speaker, audio progress and highlighted transcript line.
3. The table and note controls framed their respective cards with the timeline still visible. Both participants then left and the room cleared.

The Rust checks covered withdrawn membership, old Grid versions, stale calls, distinct cards, the 30-save cutoff, tied times and a cross-instance save. The client checks also covered a missing line, the wrong portal, navigation during loading, timeouts and an existing call.

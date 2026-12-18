# Finding a portal from its Huddle seat

A teammate sees the Grid at a different zoom. In a disposable two-client call, panning the second Grid put the left edge of the other camera at 192 px, behind a 272 px side menu. The camera kept playing and the seat only said “On grid”.

The seat now finds the existing portal by room and participant ID. A local view request keeps the viewer’s scale. A short outline identifies the face, including when it is already visible. The lookup reads the face and tray bounds once per activation. There is no extra video, animation loop or camera subscription for the seat.

[Day](design-light.png) · [Night](design-dark.png) · [Two avatars and a CAD fixture](agents.jpg)

## Browser checks

- On `#/design/chat`, the named silhouette, locate control and recording indicator fit at widths of 260, 400 and 560 px at full and half scale in both themes.
- `apps/chatserver/tests/grid-huddle-browser.mjs` ran against two local Rust processes sharing a disposable Postgres database. Separate accounts used a click. Two sign-ins with the same name used Space at different zooms. Both clients used synthetic audio and video. The hidden camera came back into view without any movement on its owner’s screen. The receiver kept the original media stream and one matching video element.
- The two-device run advanced the browser clocks to exercise lease recovery and scheduled socket renewal. A forced disconnect, live notes, agent invitations, a timeline save and replay from a third window followed. The meeting menu remained usable over a silhouette and after closing the agent picker.
- The section meeting and playback suites exercised local Whisper and Kokoro, keyboard focus on a movable pin, cursor travel, dragging two avatars, finding one of them, showing a test CAD file and replaying the discussion on the section timeline. These checks used local test services and fictional participants.

The shared service supports moving participant video. The avatar check used the server that supports movable agent seats. The shared timeline stores saved text and agent responses. The camera and microphone in these tests were browser fixtures.

## Frame timing

In a headed production build of the two-person section fixture, the receiving Edge window at 1440 by 900 and double pixel density kept one remote video playing through three reveals. Each time, a horizontal scroll moved the pin just past the right edge, then the viewer clicked its seat. The 95th percentile interval between animation frames was 33.4 ms at rest and 33.4 ms on all three reveals. The longest interval was 83.2 ms. These are page frame times. They do not measure the camera feed's frame rate, GPU memory or large rooms.

The separate board-wide GPU test missed its 60 Hz budget in development and production. With the same production fixture on the previous client code (32b51bb1) and this change, the 95th percentile was 49.9 ms dragging a note and 83.1 ms during keyboard framing. Neither run had a Huddle in that fixture. The production build with this change measured 16.7 ms for pan, pinch zoom and pan with live app frames. The two slow interactions still need investigation.

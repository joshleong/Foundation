# Meetings on the Grid timeline

These screenshots use development Grids, sample names and browser test video. No participant recordings, private boards or real invitation links are included.

## What to try

- Open a completed meeting in the timeline or use Play on timeline from the pill or Archive. The pill and Archive start playback. The timeline card frames the meeting and opens paused. Play review starts both recorded agent voices in that same timeline. Choose a line, drag either time marker, then use the main Play button. [Meeting card](timeline-card-light.png) · [expanded](timeline-inline-light.png) · [night](timeline-inline-dark.png) · [narrow](timeline-narrow-dark.png) · [two-camera test](timeline-video-playback.jpg).
- Choose the gear before or during the call. [Day](settings-day.png) · [night](settings-night.png) · [joined](joined-devices.png).
- Choose Invite an agent. [Grid work](helpers-day.png) · [Council candidates](council-night.png) · [joined picker](joined-council.png) · [Sage's reply](sage-note.png).
- Open the Council and choose the message icon. [Closed composer](council-light.png) · [open composer](council-compose-dark.png). Escape folds the field with the draft intact.

## Checks

- npm install, npm test, npm run typecheck and npm run check. The server tests exercise a real meeting room with temporary data, including who can invite and start Grid work, changes of section, off-Grid callers, local file selection, cancellation, and actual card creation via the scripted agent runtime.
- A separate isolated subscription check used a fictional participant and empty Grid. A request to Sage created one table in the meeting section. Stored cell contents matched the two requested rows and the tool log showed add_table and read_card.
- Playwright exercised two browser participants, portal placement, recording, playback through synchronized controls, seeking from the transcript, two advancing video tracks, Kokoro speech and private recording access. The agent-picker test placed Wren and Sage at the meeting and verified exactly one note from a transcript request. Fixtures on #/design covered both color schemes and compact widths.
- Rust tests used a disposable Postgres instance. The ChatForm section test joined three clients, changed cameras and microphones, recovered from a failed switch, and checked notes, leaving and history.
- A separate local desktop check used real camera and microphone input and local English speech recognition. The desktop observer showed the participant, two agent avatars and the transcript. The joined browser detached the camera. The archive contained recorded media and generated voices. No personal media was exported.

The shared ChatForm team room keeps notes and captions only. These checks do not establish media delivery between separate office networks, paid voice generation or real calendar delivery.

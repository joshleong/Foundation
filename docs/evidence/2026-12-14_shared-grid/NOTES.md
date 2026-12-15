# One team conversation in the browser and on the Grid

The shared state is a ChatForm section snapshot with the current account, active peers and recent lines. A peer has its own client ID. The Calendar receipt is an invitation snapshot. An RSVP never creates a live seat.

## Walkthrough

1. Open the [team link](https://foundation-chatserver.vercel.app/grid/company/meetings) on [desktop](team-signin.jpg) or [mobile](team-mobile.jpg). Switch the [camera on](camera-preview-0.jpg) before joining. The local preview is silent.
2. Join on the web. The [linked meeting on the Grid](room-on-grid.jpg) shows that the account joined in another window. Its transcript shows the same notes. A second join is disabled.
3. Leave in the browser and [preview in Foundation](room-welcome.jpg). Join and choose **Show on Grid**. The [same call stays beside the transcript](room-call.jpg). Move the Grid and send a note. Check it on the web.
4. Inspect the invitation in [day](light-receipt.png) and [night](dark-receipt.png) and the transcript in [day](light-team.png) and [night](dark-team.png) at `#/design/chat`.

## What was checked

- The Rust ChatForm section ran against disposable PostgreSQL. Three Chromium profiles exchanged media including a late camera and mic. Tests covered pre-join isolation, leave, caption and note ownership, capacity, follow, positioning, mute, reconnect and history.
- The Grid test routed the team origin to the loopback Rust service. It checked a browser seat, two-way notes, handoff and docking. A follow-up simulated changing the ChatForm session in a second tab. The old room closed and offered reload. The screenshots use test accounts and simulated video.
- A separate local hardware check produced a silent 960 × 540 camera preview, no published seat and no active track after switch-off. No hardware frames are included here.
- All six production client meeting, calendar and review scenarios passed. The workspace check passed with 1,862 tests passing and eight skipped.
- The desktop opens only the known meeting route. The embedded client gets a restricted message channel for section operations. The desktop keeps its sign-in token. The server still enforces account and room access.

A cross-network team call is outstanding. The web section shares roster, notes and opt-in captions. Recording and agent replay use the ordinary Grid meeting. Opening the desktop app does not transfer device consent or publish video.

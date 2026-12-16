# Restore Council from Today

A running review can reconnect with only some of its invitations confirmed. The owner can ask that host to retry them without leaving the room. The server waits for its normal authenticated handoff. The host knows the intended roster and reuses the original invitation IDs. No model starts or prompt runs as part of the restore.

## What changed on screen

The action sits below the affected Huddle in Active Grids. At [day](design-light.png) and [night](design-dark.png) on `#/design/today`, Escape closed the confirmation and returned focus. The list fit at widths of 209, 240, 260, 296, 360, 400 and 560 CSS pixels.

| Before renewal | Requested | After renewal |
| --- | --- | --- |
| ![One confirmed agent and an inline confirmation](restore-confirm.png) | ![A disabled action while waiting for the host](restore-waiting.png) | ![All three agents and one device](restore-ready.png) |

## How to verify

Run `node apps/chatserver/tests/restore-review-browser.mjs` with two disposable Rust dev servers on ports 26555 and 26556 sharing PostgreSQL, and Vite on 26741. Set `HUDDLE_EVIDENCE` to an existing directory to capture the three states. The browser signs in separately from a simulated host socket. This check uses fictional work and no camera or microphone.

Cancel sent zero requests and returned focus. The primary button met 4.5:1 contrast on the live Today background. Confirm sent one request. The room, start time, session and first greeting stayed intact. On renewal through the second server the host retried three original invitations. Exactly three distinct greetings were present and the control disappeared on the next poll.

The database tests in `apps/chatserver/tests/grids/active_grids.rs` also cover simultaneous requests to separate instances, a stale request, another editor, a viewer, a different portal, a passive watcher, Stop, a new sender and a new transcript line. The server cannot infer how many members the owner planned. With a roster of one or two the control may return after a successful renewal.

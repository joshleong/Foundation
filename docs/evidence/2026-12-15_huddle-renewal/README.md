# Recovering a Huddle when the socket stays open

Two Chromium clients used separate temporary sessions for the same test account, synthetic cameras and microphones, two local Rust servers and a disposable PostgreSQL database. No company Grid or live call was used in these tests.

- [Browser check](browser.txt) ran with `HUDDLE_SAME_ACCOUNT=1` in `apps/chatserver/tests/grid-huddle-browser.mjs`. Each socket first received a real lease confirmation from its server. Advancing both browser clocks by 46 seconds without the next confirmation caused an early handoff. Both peer IDs and the original media streams survived. Replaying the observed lease at 25-second intervals on those accelerated clocks exercised the separate 235-second rotation. Explicit disconnect, live notes, the pinned portal and cleanup also passed.
- [Wall-clock check](wall-time.txt) added HUDDLE_REAL_TIME=1. A separate call ran for more than five minutes without accelerated clocks or injected lease events. Both clients kept their peer IDs and streams through scheduled renewal and a forced disconnect. The log omits Vite development reload messages.
- `apps/client/test/media-devices.test.ts` covers a replacement that also stops responding. At 65 seconds the camera and microphone are released. A pending or superseded socket cannot extend the active deadline.
- `node --test scripts/review-host.test.mjs` uses a loopback WebSocket and a simulated timer expiry. The host waits for the replacement roster and keeps the same instance ID. A lost reply, retry, process restart and interrupted ChatForm delivery still produce one Grid card and one post.
- The Rust integration suite checks that only renewable seats negotiate the deadline. The new message uses the existing database tick.

A temporary absence from Today prompted this check. The test isolates a failure mode and does not establish the upstream cause of that incident.

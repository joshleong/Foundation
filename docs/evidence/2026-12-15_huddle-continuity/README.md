# Huddle continuity and local speech

The original desktop lost its signaling connection at about five minutes on the shared server. Its next version could reconnect, but counted one name for two active cameras. The [earlier card](before.png) shows that count.

## Two windows, one account

Run the [two-server setup](../2026-12-15_shared-huddles/README.md) with the updated server and client. Set `HUDDLE_SAME_ACCOUNT=1` and `HUDDLE_REAL_TIME=1` to run the browser test for 305 seconds. Omit `HUDDLE_REAL_TIME` for the accelerated version.

- [A second sign-in previews the existing camera](watch.png) from the same Grid and Huddle. It can see the video at reduced zoom without sending a stream.
- [Both devices join](both.png). The card counts both senders. A listener alone does not add a seat. The client can identify the other device on the same account.
- The [wall-clock run](wall-clock.txt) kept both remote MediaStream objects and peer IDs through renewal. A forced socket loss also recovered. [Live notes](notes.png) and the [pinned portal](portal.png) reached the second device. Both clients left and the card cleared.
- The test uses two Chromium contexts, test media and two Rust processes on one computer. It does not exercise a firewall between devices or measure internet bandwidth.

## Shared helpers

Check the [day](design-day.png) and [night](design-night.png) specimens in `#/design/chat`. Run the companion in `scripts/meeting-voice/companion.mjs` with the installed models. Use `HUDDLE_KOKORO=1` with two different accounts in the browser test.

The [invite menu](invite.png) offers Sage and Piper. [Their avatars](stage.png) join both windows. A sentence about testing Torotron and a microphone commitment produced [shared replies](replies.png). Chromium played five local WAV clips. A separate browser check ran synthetic speech through the actual audio worklet and local Whisper. No personal camera or microphone was used for these captures.

All 96 Rust tests passed with the database required, including room isolation, same-session takeover on a second process, the old socket closing, a distinct second sign-in, helper dismissal and cleanup.

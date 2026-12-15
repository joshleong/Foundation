# Live meetings in a section · 14 December 2026

The room and the transcript belong to the section. The recording belongs to a session. A video portal follows the participant's own connection, with positions sampled during a recording. The team can replay the session after closing the room.

## What ran

- Two independent signed-in Chromium contexts started from a meeting link. Both received moving video frames and live audio tracks over direct WebRTC. The test checks decoded pixels and audio track state on each side. A separate test covers opt-in relay behavior.
- A local ChatForm user received the invitation in a direct message. The Slack stand-in received one post to the selected channel. The sign-in check preserved the board and portal through a simulated Google redirect. It skipped calendar access, connected in Settings and disconnected. Server tests exercise the Google exchange, verified address, event creation, retries and access rules with stand-ins.
- A participant pinned a camera, dragged it, followed the cursor and returned it to the room. The other participant received video and saw the position change. Replay displayed a portal marker in the recorded section. Earlier unsampled motion is not reconstructed.
- The browser speech test supplied interim and final results. A separate microphone test played a synthesized phrase through a media track, a 16 kHz worklet and real local Whisper. No phrase was uploaded while muted. Requests before joining and after leaving were denied.
- The live demo used two synthetic cameras and a synthetic mic. English Whisper recognized “We decided on the blue finish” and “Sage, what did we decide?” Piper responded to a typed follow-up. Kokoro generated the three responses on the host CPU. After signing in again from the meeting link, Archive played two 640-pixel-wide camera clips and an archived voice together. The walkthrough adds a Kokoro narrator and mixes the participant and saved agent clips into the browser capture.
- The voice settings check intercepted the API option locally. No invitation or speech request was sent by selecting that option or trying it without confirmation. A confirmed request named the selected voice. The server test verified one mock ElevenLabs call, the answer text and reuse of the recorded bytes.
- The ChatForm chapter of the design library was checked in day and night at 260, 400 and 560 CSS pixels. The meeting samples fit their available widths. The production client and the local development build were both exercised.

## Reading the evidence

The numbered views cover the lobby, agents, day and night call, timeline, replay and local mic check. The invitation views show the exact reviewed message. The portal images come from the peer's browser. The calendar and API voice images use simulated account availability. No external recipients were contacted. The video and audio are synthetic. No production secrets, real attendees or paid calls were needed.

## Checks

The workspace check passed with 1,821 tests passing and eight skipped. TypeScript, the plan check, production client build and security scan passed. All four production Chromium checks for section meetings and calendar connection passed. See the demo images for the spoken session.

The separate large-board frame test still needs work. At 1440 × 900 and 2× scale on Windows, animated framing missed the 5% budget with 5.9% of frames over budget in [the combined run](gpu/frames.json). In the same isolated setup, [the starting commit](gpu/base.json) had 4.4% over budget and [the updated build](gpu/isolated.json) had 5.5%. The latter also had 5.1% over budget during pane and search transitions. The p95 for animated framing went from 16.8 ms to 33.2 ms. This test uses a large grid without a call. The [WebKit run](perf/frames.json) passed on Windows.

## Limits

Physical cameras and microphones, long sessions, cross-network NAT traversal, packaged desktop playback and real Google, Slack and ElevenLabs accounts need separate checks. Browser recognition can use a third-party service. Selecting Whisper processes each phrase on the Foundation host. Local helpers use short rules and recent meeting lines. A configured model agent is required for open-ended conversation.

# Section Huddles and replay

All fixtures use disposable people and Grids. No production meeting, user camera or microphone appears here.

## Quick Add and the call bar

[Day](setup-560-light.png) · [Night](setup-560-dark.png) · [Narrow](setup-260-light.png) · [Wide](setup-1100-light.png) · [Device settings](devices-400-dark.png) · [Access](permissions-400-light.png)

Chromium and WebKit displayed the Chat specimen on `#/design` in both themes. The lobby and dock had zero overflow at 260 × 360, 400 × 420, 560 × 420 and 1100 × 650. The three Council portraits use cached cutouts, with the Council’s resting eyes. The people in this fixture have initials. The test checks a single ChatForm invitation, a direct helper invitation, missing desktop companion and private rooms.

## Video and speech

[Resize](portal-enlarged-day.jpg) · [Night](portal-enlarged-night.jpg) · [Return](portal-docking.jpg) · [Reduced motion](portal-docking-reduced.jpg) · [Listening](mira-listening.png) · [Speaking](mira-speaking.png)

Two clients checked the note-style rim, shared width and docking. On Leave the docked strip passes through intermediate widths at full opacity and returns the toolbar to its measured resting width. Edge with GPU and screen sharing measured 59.6 fps wheel and 58.6 fps drag. The 95th percentile frame times were 16.8 and 16.7 ms. The scripted pan had a 33.4 ms 95th percentile.

The hearing check on port 26741 exercised a real audio worklet with synthetic microphone input and stand-ins for the speech and Council responses. It checks muted join, speaking to Mira after unmuting, transcription off, resumption and a name on its own. The animation check used a real shared avatar rig and simulated system speech.

The installed companions also ran a separate audio round trip, without opening a microphone. Kokoro voiced “Hey Mira, what should we check before the prototype review?” Whisper returned the same words and the same spelling of Mira. Local Qwen 2.5 answered. Kokoro rendered the reply to a 2,443,244 byte WAV in memory.

## Timeline

[Two local clients](two-clients.png) · [Previous huddles](previous.png) · [Replay](replay.png)

[Focused replay in day](framing-light.png) · [Night](framing-dark.png) · [Fit section](overview.png) · [Shared screen and portal](screen-portal.png)

In the Grid timeline the camera centers the Huddle when the rest of the section would shrink its faces. Fit section reveals the surrounding cards. Focus Huddle returns to the call at the same time. The design page checks the transcript alongside the Grid and its separate view in a narrow player. The placement tests check a tall section, a pin over a seated participant and two portals near the same corner. Only the compact player adjusts an overlapping portal. The recorded coordinates stay intact.

Two local Rust instances shared a disposable PostgreSQL database. Ada and Kai exchanged synthetic video and audio, resized a pinned camera, reconnected and left. Ada enabled local media capture. Each client found its own notes after leaving. Ada’s recording contained only her tracks. No transcript was published. After reload the player reconstructed the pin and its resized width.

The browser test in `device-timeline.spec.ts` added a note through the Grid harness, moved the portal, shared the simulated screen and returned the camera to the room. It replayed both streams after reload, sought backward and forward and checked the exported Grid at two offsets with `scripts/replay-huddle.mjs`. The host’s typed line survived. A second person’s line was excluded. The export contains no recorded audio or video. Grid exports are sensitive because they include the entire Grid snapshot and updates.

See [timeline](../../timeline.md) and [ChatForm](../../chatform.md) for coverage and limits.

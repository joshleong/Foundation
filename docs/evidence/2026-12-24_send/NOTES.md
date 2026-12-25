# Send: files, photos and words between devices (2026-12-24)

Josh: "the features of LocalSend, using our Rust engine … send files around easily built into Foundation, possibly in the clipboard features … find other devices, especially the iOS version of Foundation, which should have the camera and photo roll … see the devices on the network, add Tailscale clients and reach out to devices we know Foundation is installed on." The design is `docs/send.md`.

All of this ran on a cloud Linux machine with no screen, on a virtual display (Xvfb, WebKitGTK). Pictures 01–05, 07, 08 are the real desktop app (`apps/client/src-tauri`, dev build). Pictures 06 and 09–12 are the iPhone app's real shell and native side (`apps/mobile/src-tauri`), run as a desktop window, as its README describes. The iPhone itself, a Mac and Xcode were not available. The other device in 01–05 and 10–12 is `crates/foundation-send/examples/peer.rs`: the same engine, on the command line.

| # | What | How it was checked |
|---|---|---|
| 01 | The peer asks to send a photo. Receive is on, and the request shows over the app, above the open Clipboard. | The first try drew it under the Clipboard pane (`--z-call` is below the floor). It is on the floating-call layer now. |
| 02 | Accepted. The photo is a clip under Captures, "From Peer · 800 × 600". | The bytes on disk match the sent file (`cmp`). |
| 03, 04 | Words: the card shows them; on Accept they're on the clipboard (toast) and under Received with Copy. | |
| 05 | The desktop sends a 3 MB STEP file to "Kai's laptop" (the peer, added by address) through the system's file dialog. The chip says Sent. | The peer's copy matches byte for byte. |
| 06, 07, 08, 09 | The phone shell picks a photo (Files), presses "vm" (the desktop): "Asking…". The desktop comes forward with the request. Accepted: the photo is under Received and a clip; the phone says Sent. | The bytes match. This run found a bug: a picked file was read after the input was cleared, so nothing was picked. Fixed: the list is copied first. |
| 10, 11, 12 | The phone shell receives: its engine took :53319 (53317 and 53318 were taken), the peer's words and photo each asked first, and Received shows the photo with Share… and the words with Copy. | |
| design-* | `#/design` → Cards → Send to a device: the rail at 560, 400 and 260 px in the Clipboard's room, by day and night; the ask card on paper by day and night. | The first look found day-time text dark on the room (the specimen lacked `.f-room`) and a white Accept on a light card. Both fixed. |

Also checked:

- **The team's list.** Turning Receive on registered the desktop on the server under the signed-in person, read back from `send_devices`. Its address list was empty because this machine's address is not private, and only private and tailnet addresses are kept.
- **Tests.**
  - `cargo test` in `crates/foundation-send`: 29 tests. Two engines exchanged text and a 3 MB file. Also covered: decline; a changed certificate refused; upload tokens, IP, size and SHA checked; hostile names kept in the folder; nothing listening until Receive; one incoming transfer at a time; the LocalSend JSON names; the tailnet parse.
  - `crates/foundation-send-tauri`: 2 tests.
  - `apps/mobile/src-tauri`: 8 tests, including the register script.
  - `apps/server/test/devices.test.ts`: 7 tests. Only a person registers; whose device it is comes from the session; one owner per fingerprint; private and tailnet addresses only; viewers read nothing; removal needs confirm and the owner.
  - `apps/client/test/send.test.ts`: 9 tests. An owner's name comes only from the team's list; this device never lists itself; tailnet-only peers; probes; unencrypted devices.
  - `design.test.ts`: it caught a background transition and a left-edge stripe, both changed.

Not checked here: the iPhone build itself (it needs a Mac: `.github/workflows/mobile.yml`), multicast between two machines (one machine can't hear its own), Tailscale (not installed here), a stock LocalSend app, and the packaged desktop app on Windows and macOS.

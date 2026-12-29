# Send: files, pictures and words between your devices

Foundation's own way to move a file, a photo or a piece of text from one device to another: the
office PC to the iPhone, the iPhone to the laptop, the laptop to a colleague's desktop on the same
Wi-Fi or across the tailnet. Nothing goes through a cloud. It speaks the **LocalSend protocol
v2.2** (published at github.com/localsend/protocol), so it also trades with any LocalSend app on
Android, Windows, macOS or Linux. The engine is ours, in Rust (`crates/foundation-send`); the
`send` Tauri plugin (`crates/foundation-send-tauri`) gives it to the desktop shell
(`apps/client/src-tauri/src/send.rs`) and the iPhone shell (`apps/mobile/src-tauri`), which differ
only in their options (device type, multicast, where things arrive, what happens when someone
asks). None of LocalSend's code (Flutter) is used: the engine was written from the protocol's
published description.

## The rules it keeps

These come from `CLAUDE.md` (the network's invariants) and ADR-001 §8 (our network: "typed
address, or mDNS as a suggestion only; a person enrols"; "pinned self-signed TLS").

1. **This device listens only after its person turns Receive on** (as a Foundation server listens
   beyond loopback only by an admin's press: here it is each person's own device and switch). Off, nothing binds beyond
   loopback: no TCP server, no multicast answers. The switch is remembered on the device.
2. **Every incoming transfer asks.** The sender's request is held open until the person presses
   Accept or Decline (two minutes, then it is declined). Nothing is written before Accept.
3. **A device is its certificate.** Each device makes one self-signed certificate on first use
   and keeps it. Its fingerprint (SHA-256 of the certificate, hex) is its identity, as in
   LocalSend. A sender pins the fingerprint it discovered: a connection that presents any other
   certificate is refused, so a device on the network cannot stand in for another. A caller that
   presents its own certificate (Foundation does) is known by that, not by what its body claims.
4. **Found is a suggestion.** Multicast, a scan of the subnet and the tailnet list only suggest
   devices. A device is *yours* or *your team's* only when its fingerprint was registered with the
   Foundation server by a signed-in person (below), and only then is it shown with that person's
   name. Everything else shows the name it gave itself, marked as such.
5. **Only what the person picked leaves.** Sending is a person's press: a file, a photo, a clip,
   the clipboard's text. No agent, timer or token sends.
6. **Plain http is not spoken.** A LocalSend device with encryption turned off is listed and
   marked "not encrypted"; Foundation does not send to it or take from it.
7. **A name from the network is untrusted.** A file name is cut to its last path part, stripped
   of control characters, capped at 200 bytes, and never overwrites: `photo.jpg`, `photo (2).jpg`.
   Bytes past the declared size are refused; a declared SHA-256 that does not match is refused
   (422) and the partial file removed.

## The shape

```text
Identity   { fingerprint, alias, deviceModel, deviceType, port }        this device, from its certificate
Device     { fingerprint, alias, deviceModel, deviceType, foundation?,  a device seen on the network
             addr: ip:port, foundBy: multicast|scan|tailnet|known|typed,
             encrypted, lastSeen }
Transfer   { id, direction: out|in, peer: {fingerprint, alias},          one exchange, a state machine:
             items: [{ id, name, size, mime, text? }],
             state: asking | waiting | moving | done | declined | failed | cancelled,
             sent: bytes, total: bytes, error?, savedTo? }
```

`foundation` is the engine's version, carried as an extra field in the announcement and the
registration (LocalSend ignores fields it does not know). It says the other side is Foundation.

States:

| Out (this device sends) | In (this device receives) |
|---|---|
| `waiting`: asked, the other person has not answered | `asking`: the person here has to answer |
| `moving`: bytes going, `sent` of `total` | `moving`: bytes coming |
| `done` · `declined` · `failed` (with why) · `cancelled` | `done` (`savedTo`) · `declined` · `failed` · `cancelled` |

Text is an item with `mime: text/plain` and its words in `text` (LocalSend's `preview`); it needs
no upload, so a transfer of only text is `done` the moment it is accepted.

## How devices are found

| Way | When | What it does |
|---|---|---|
| **Multicast** | Receive on, and each **Search** | Announces on 224.0.0.167:53317; answers others' announcements with `POST /register` (or a multicast reply). |
| **Scan** | Each **Search**; the iPhone's main way | `POST /register` to every address of each private /24 this device is on, 48 at a time, 600 ms each. A computer that is there and has nothing on :53317 is asked on the three ports after it, where a second app on one computer lands. The page is told how far it is (`looking`: asked, of, which networks, done). |
| **Tailnet** | Each **Search**, desktop | Reads `tailscale status --json` (the CLI, found as the server's `tailnet.ts` finds it) and probes each online peer's tailnet address on :53317. Peers that don't answer are listed as *on your tailnet, not receiving*. |
| **Known** | Opening Send, and each **Search** | The devices registered on the Foundation server by your team (`GET /api/devices`): probes each address it gave. And the Foundation devices this one has met, at their last address (`known.json` beside the identity, 40 at most): how the iPhone, whose shell can't read the team's list, finds the office PC over the tailnet again. |
| **Typed** | An address in the same field, and **Add** | Probes an address a person types: an IP, a computer's name or a `*.ts.net` name. |

Unfolding Send searches by itself, unless one ended within the last minute. A device whose Receive is off
listens to nothing (rule 1) and cannot be found, so a search that finds nothing says what to turn on there.
macOS asks a person once whether Foundation may use the local network, the first time it searches.

## Your team's devices (the server)

`apps/server/src/devices.ts`, table `send_devices`.

- `POST /api/devices` `{ fingerprint, alias, deviceType, port, addresses[] }`: a signed-in person
  registers *this* device as theirs. Who it belongs to is the session's to say, never the body.
  Addresses are kept only if private (10/8, 172.16/12, 192.168/16) or tailnet (100.64/10); others
  are dropped. Re-registering the same fingerprint updates it; a fingerprint registered by someone
  else is refused (409).
- `GET /api/devices`: every member's registered devices, with the person's name. Viewers and
  people who are not signed in get nothing.
- `DELETE /api/devices/:fingerprint` with `{ confirm: true }`: removes one of your own.

The desktop app registers itself when Receive is turned on. The iPhone app registers itself from
the server's page once Foundation has loaded there and Send is receiving (`register.js`, run by the
native side as `redeem.js` is), so the session never leaves the webview.

## The pieces

| Where | What |
|---|---|
| `crates/foundation-send` | The engine: identity, the HTTPS receiver, the sender, discovery, the tailnet, safe names. `cargo test` there; `examples/peer.rs` is a second device on the command line. |
| `crates/foundation-send-tauri` | The `send` plugin: `plugin:send\|state, receive, rename, look_around, add, tailnet, stage, items, answer, cancel, read`; the `foundation-send` event. Files go from the page in slices (`stage`), as `clip_save` does. |
| `apps/client/src/send/` | The page's model (`model.ts`, tested in `test/send.test.ts`), store, rail, ask card, Received tab, and what arrives becoming clips (`arrivals.ts`). |
| `apps/client/src-tauri/src/send.rs` | The desktop's options, and opening or showing a file that arrived. |
| `apps/mobile/src/Send.tsx`, `send.ts`, `src-tauri/src/register.js` | The iPhone's Send tab, its line to the plugin (it asks for the state; the shell has no event permission), and registering from the server's page. |
| `apps/server/src/devices.ts` | The team's devices, tested in `test/devices.test.ts`. |

## Where a person sees it

- **Desktop: the Clipboard tool.** A mark at the right end of its bar, with how many devices are here now
  and a dot while this one receives. It unfolds to one field that picks among the devices by name, searches
  the network, or asks an address typed into it; then each device as a chip (glyph by type, its name, who it
  belongs to): yours, your team's, Foundation nearby, other apps nearby, the tailnet. Drop files on a chip, drag a clip onto
  it, or press it to send the clipboard's text or pick files. **Receive** is a switch beside
  this device's name. What arrives lands in a **Received** tab: pictures and videos become clips (so they
  can be marked up, dragged out or put on a grid), other files are listed with Open and Show in
  folder, text is copied to the clipboard and shown.
- **iPhone: a Send tab** in the shell (beside Foundation and Code): Camera, Photos, Files and
  Paste make the items; the device list sends them; Receive and what arrived are below. Photos
  and the camera come from iOS's own pickers (no access to the whole library is asked for).
  What arrives is kept in the app's folder, visible in the Files app.

## Not done here

- **Multicast on the iPhone** needs Apple's multicast networking entitlement, which Apple grants
  on request. Until then the iPhone finds devices by scan, by the team's list and by address, and
  others find it when it registers with them.
- **The iPhone receives only while Foundation is open** (iOS stops a backgrounded app's sockets).
- **Resuming a broken transfer** and **sending a folder** are not built; LocalSend's download API
  (a browser fetching from this device) is not served.

# foundation-send

Foundation's way to move files, photos and text between devices on the same network or tailnet,
with no cloud in between. The desktop shell (`apps/client/src-tauri`) and the iPhone shell
(`apps/mobile/src-tauri`) both embed it. The design, and the rules it keeps, are in
[`docs/send.md`](../../docs/send.md).

It implements the **LocalSend protocol v2.2**, written from its published spec
(github.com/localsend/protocol). No LocalSend code is used. That means it also works with stock
LocalSend apps that have encryption on. It only speaks HTTPS: each device has one self-signed
certificate (ECDSA P-256, in `identity.pem`) and is pinned by that certificate's SHA-256. TLS is
rustls with the ring provider only (no aws-lc-rs and no OpenSSL), so it builds for iOS.

## API

```rust
let engine = Engine::new(Config { alias, device_model, device_type, port: DEFAULT_PORT,
    identity_dir, save_dir, version, multicast: true }, Arc::new(|ev: Event| { /* to the UI */ }))?;
engine.identity();                                  // fingerprint, alias, port, ...
engine.start_receiving().await?;  engine.stop_receiving().await;   // nothing listens until a person turns Receive on
engine.look_around(vec![(addr, FoundBy::Tailnet)]).await;          // multicast + /24 scan + these addresses
engine.probe(addr, FoundBy::Typed).await?;          // one address
let id = engine.send(&fingerprint, vec![Outgoing::File { path }, Outgoing::Text { text }]).await?;
engine.answer(&incoming_id, true)?;                 // every incoming transfer asks first
engine.cancel(&id).await;  engine.devices();  engine.transfers();
tailnet_peers().await?;                             // `tailscale status --json` (desktop only)
```

Events are `Device`, `DeviceGone` (reserved: nothing is pruned), `Transfer` (every state change,
plus progress about ten times a second) and `Receiving`. They serialize as `{"kind": "...", ...}`
in camelCase, ready for a webview. `Error` serializes as its message, which is written for people
to read.

## Test

```sh
cargo test --manifest-path crates/foundation-send/Cargo.toml
cargo clippy --manifest-path crates/foundation-send/Cargo.toml --all-targets
cargo tree --manifest-path crates/foundation-send/Cargo.toml -i aws-lc-rs   # must find nothing
```

The integration tests (`tests/send.rs`) run two or three engines on 127.0.0.1 with multicast off.
They cover identity, two-way register, text, a 3 MB file, decline, a changed certificate, hostile
file names, cancelling, one incoming transfer at a time, and that nothing listens unless receiving.
The unit tests in `src/` cover upload checks (token, IP, size, SHA-256), the LocalSend JSON shapes,
name cleaning and parsing tailnet status.

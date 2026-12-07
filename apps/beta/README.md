# Foundation Beta

The desktop shell of the flowform-server line (`docs/flowform-transport.md`). It shows the same
client as Foundation (`apps/client`), built with `VITE_BACKEND=flowform` (`apps/client/.env.beta`),
and talks only to flowform-server, from Rust (`src-tauri/src/flowform`). It installs beside
Foundation under its own name and bundle id, and does not update itself.

From the repo root:

```
npm run tauri:beta -- dev
npm run tauri:beta -- build --config src-tauri/tauri.release.conf.json
```

`flowform-protocol` comes from the Form Industries Cargo registry (`.cargo/config.toml`): Cargo
needs a token for it in your own credentials. That is why this shell has its own folder and
`Cargo.lock`: Foundation's shell (`apps/client/src-tauri`) names no private registry and builds
without one.

# The clipboard's bar, its two ways out, and an update that ends what Foundation left running (2026-12-31)

The pictures are `e2e/clipboard-window.spec.ts` with a stand-in for the desktop shell, day and night, at 440 px.

- `01`, `02`: the bar at rest and unfolded. On every frame of both ways the bar's buttons stand at the same places, the bar keeps its height and the whole only grows or only shrinks.
- `03`: the cross, where Foundation's window and a server it started would go too. Where neither would, one press quits.

## The installer, before and after

Tauri's installer looks for `tauri-app.exe` and nothing else. The app's helpers and its built-in server run from `server\node.exe`, which the installer replaces as well.

Two small silent installers were built with Tauri's own check, lifted from its CLI: one without and one with the hook in `src-tauri/chatform.nsh`. Each was run on a scratch folder whose two programs were copies of Node, left running.

| | main program | `server\node.exe` | took |
| --- | --- | --- | --- |
| before (main and one helper running) | replaced | **old, and still running** | 37.7 s |
| with the hook (two helpers running) | replaced | replaced, both ended | 11.8 s |

"Before" ran silently, so the locked file was passed over and it still answered success. In the mode an update uses, which shows a window, NSIS stops there and asks Abort, Retry or Ignore.

Not run: the packaged installer and a real update from one release to the next.

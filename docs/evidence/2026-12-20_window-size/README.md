# The window opens large and where it was left (2026-12-20)

Josh: "Foundation should start larger on the screen or remember its last size, it's much better
wider and taller on the screen considering its design."

`apps/client/src-tauri/src/window_size.rs`. Foundation Beta's shell is untouched.

## The real window on Windows

A debug build of this checkout's shell (`cargo build` with `TAURI_CONFIG` setting a throwaway
identifier, `co.normallab.foundation.windowcheck`, so it had its own data folder and did not meet
the installed app's single-instance lock), started by hand on this PC: one 6016 × 3384 screen at
200 %, work area 3008 × 1644 logical. The window was read and moved with Win32 (`GetWindowRect`,
`SetWindowPos`, `ShowWindow`, `WM_CLOSE`) from PowerShell, which sees logical pixels; `window.json`
is physical. The window rect includes the few pixels of frame Windows keeps around a frameless window.

| | Done | Window (logical) | `window.json` (physical) |
|---|---|---|---|
| A | First start, no file | 2720 × 1487 at 151, 82: nine tenths of the work area, centred | not written |
| B | Moved and sized to 1700 × 1000 at 250, 180 | | `{"x":500,"y":360,"width":3374,"height":1985,"maximized":false}` |
| C | Maximized | | the same, `"maximized":true` |
| D | Closed (to the tray), the process ended | still running after the close | |
| E | Started again | maximized | |
| F | Restored | 1700 × 1000 at 250, 180 | `"maximized":false` |
| G | Started again | 1700 × 1000 at 250, 180, not maximized | |
| H | File says x = -9000 (a screen unplugged) | 2720 × 1487 at 151, 82: the first-start rule | |
| I | File says x = -400 (overhanging the left) | brought in to x = 0, y = 150 | |
| J | File says maximized, and the tray-start marker present | hidden (zoomed set for when it shows); marker taken | |

The first build placed the window after building it hidden: F then restored to 784, 372, the
builder's centre for 1440 × 900, because Windows kept the creation position as the one a restore
returns to. The window is now created at its size and place (tao maximizes after
`CreateWindowExW`), which is the run above.

## Not run

The packaged (release) app, `tauri dev` against a dev server, a second monitor plugged or
unplugged for real (H stands in for it), a mixed-DPI pair of screens, showing the window from
the tray after a tray start (J), and a Mac.
